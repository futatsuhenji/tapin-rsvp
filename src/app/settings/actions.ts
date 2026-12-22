// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use server';

import {
    generateRegistrationOptions,
    verifyRegistrationResponse,
} from '@simplewebauthn/server';
import { and, asc, eq } from 'drizzle-orm';
import { refresh } from 'next/cache';
import { cookies } from 'next/headers';

import { passkeys } from '@/db/schema';
import { getDatabase } from '@/lib/database';
import { getRedisClient } from '@/lib/redis';
import { failure, requireUser, success } from '@/utils/action';
import {
    PASSKEY_CHALLENGE_TTL_SECONDS,
    consumeChallenge,
    credentialResponseSchema,
    getRelyingParty,
} from '@/utils/passkey';
import { THEME_COOKIE, THEME_COOKIE_MAX_AGE_SECONDS, parseTheme } from '@/utils/theme';

import type { PublicKeyCredentialCreationOptionsJSON, RegistrationResponseJSON } from '@simplewebauthn/server';
import type { ActionResult } from '@/utils/action';
import type { Theme } from '@/utils/theme';


/**
 * このブラウザで使用する配色を保存する。
 *
 * @param theme - 配色の設定
 */
export async function saveTheme(theme: Theme): Promise<void> {
    const cookieStore = await cookies();
    cookieStore.set(THEME_COOKIE, parseTheme(theme), {
        maxAge: THEME_COOKIE_MAX_AGE_SECONDS,
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
    });
}


/** 登録済みのパスキー */
export type PasskeyItem = {
    id: string;
    deviceType: string;
    backedUp: boolean;
    createdAt: string;
    lastUsedAt: string | null;
};


/**
 * 登録済みのパスキーの一覧を取得する。
 *
 * @returns パスキーの一覧
 */
export async function listPasskeys(): Promise<PasskeyItem[]> {
    const user = await requireUser();
    const database = await getDatabase();
    const items = await database
        .select({
            id: passkeys.id,
            deviceType: passkeys.deviceType,
            backedUp: passkeys.backedUp,
            createdAt: passkeys.createdAt,
            lastUsedAt: passkeys.lastUsedAt,
        })
        .from(passkeys)
        .where(eq(passkeys.userId, user.id))
        .orderBy(asc(passkeys.createdAt));
    return items.map((passkey) => ({
        ...passkey,
        createdAt: passkey.createdAt.toISOString(),
        lastUsedAt: passkey.lastUsedAt?.toISOString() ?? null,
    }));
}


/**
 * パスキーを削除する。
 *
 * @param id - パスキーID
 */
export async function deletePasskey(id: string): Promise<ActionResult> {
    const user = await requireUser();
    const database = await getDatabase();
    const deleted = await database.delete(passkeys)
        .where(and(eq(passkeys.id, id), eq(passkeys.userId, user.id)))
        .returning({ id: passkeys.id });
    if (deleted.length === 0) return failure('パスキーが見つかりません');
    refresh();
    return success();
}


/**
 * パスキー登録のオプションを生成する。
 *
 * @returns 登録オプション
 */
export async function getPasskeyRegistrationOptions(): Promise<ActionResult<PublicKeyCredentialCreationOptionsJSON>> {
    const user = await requireUser();
    const database = await getDatabase();
    const rp = getRelyingParty();
    const existing = await database
        .select({ id: passkeys.id, transports: passkeys.transports })
        .from(passkeys)
        .where(eq(passkeys.userId, user.id));
    const options = await generateRegistrationOptions({
        rpName: rp.name,
        rpID: rp.id,
        userName: user.email,
        userID: new TextEncoder().encode(user.id),
        attestationType: 'none',
        // 同じ認証器への重複登録を防ぐ
        excludeCredentials: existing.map((passkey) => ({ id: passkey.id, transports: passkey.transports ?? undefined })),
        authenticatorSelection: { residentKey: 'required', userVerification: 'preferred' },
    });
    const redis = await getRedisClient();
    await redis.set(`passkey-registration:${user.id}`, options.challenge, {
        expiration: { type: 'EX', value: PASSKEY_CHALLENGE_TTL_SECONDS },
    });
    return success(options);
}


/**
 * パスキーを登録する。
 *
 * @param credential - 認証器から返された資格情報
 */
export async function registerPasskey(credential: unknown): Promise<ActionResult> {
    const user = await requireUser();
    const parsed = credentialResponseSchema.safeParse(credential);
    if (!parsed.success) return failure('パスキーを登録できませんでした');

    const expectedChallenge = await consumeChallenge(`passkey-registration:${user.id}`);
    if (!expectedChallenge) return failure('登録の有効期限が切れました。もう一度お試しください。');

    const rp = getRelyingParty();
    let verification;
    try {
        verification = await verifyRegistrationResponse({
            response: parsed.data as unknown as RegistrationResponseJSON,
            expectedChallenge,
            expectedOrigin: rp.origin,
            expectedRPID: rp.id,
            requireUserVerification: false,
        });
    } catch (e) {
        console.error('Failed to verify passkey registration', e);
        return failure('パスキーを登録できませんでした');
    }
    if (!verification.verified) return failure('パスキーを登録できませんでした');

    const { credential: registered, credentialDeviceType, credentialBackedUp } = verification.registrationInfo;
    const database = await getDatabase();
    await database.insert(passkeys).values({
        id: registered.id,
        userId: user.id,
        publicKey: registered.publicKey,
        counter: registered.counter,
        transports: registered.transports ?? [],
        deviceType: credentialDeviceType,
        backedUp: credentialBackedUp,
    });
    refresh();
    return success();
}
