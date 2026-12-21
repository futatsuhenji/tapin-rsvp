// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use server';

import {
    generateRegistrationOptions,
    verifyRegistrationResponse,
} from '@simplewebauthn/server';

import { getPrismaClient } from '@/lib/prisma';
import { getRedisClient } from '@/lib/redis';
import { failure, requireUser, success } from '@/utils/action';
import {
    PASSKEY_CHALLENGE_TTL_SECONDS,
    consumeChallenge,
    credentialResponseSchema,
    getRelyingParty,
} from '@/utils/passkey';

import type { PublicKeyCredentialCreationOptionsJSON, RegistrationResponseJSON } from '@simplewebauthn/server';
import type { ActionResult } from '@/utils/action';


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
export async function listPasskeys(): Promise<ActionResult<PasskeyItem[]>> {
    const user = await requireUser();
    const prisma = await getPrismaClient();
    const passkeys = await prisma.passkey.findMany({
        where: { userId: user.id },
        select: { id: true, deviceType: true, backedUp: true, createdAt: true, lastUsedAt: true },
        orderBy: { createdAt: 'asc' },
    });
    return success(passkeys.map((passkey) => ({
        ...passkey,
        createdAt: passkey.createdAt.toISOString(),
        lastUsedAt: passkey.lastUsedAt?.toISOString() ?? null,
    })));
}


/**
 * パスキーを削除する。
 *
 * @param id - パスキーID
 */
export async function deletePasskey(id: string): Promise<ActionResult> {
    const user = await requireUser();
    const prisma = await getPrismaClient();
    const { count } = await prisma.passkey.deleteMany({ where: { id, userId: user.id } });
    return count > 0 ? success() : failure('パスキーが見つかりません');
}


/**
 * パスキー登録のオプションを生成する。
 *
 * @returns 登録オプション
 */
export async function getPasskeyRegistrationOptions(): Promise<ActionResult<PublicKeyCredentialCreationOptionsJSON>> {
    const user = await requireUser();
    const prisma = await getPrismaClient();
    const rp = getRelyingParty();
    const existing = await prisma.passkey.findMany({
        where: { userId: user.id },
        select: { id: true, transports: true },
    });
    const options = await generateRegistrationOptions({
        rpName: rp.name,
        rpID: rp.id,
        userName: user.email,
        userID: new TextEncoder().encode(user.id),
        attestationType: 'none',
        // 同じ認証器への重複登録を防ぐ
        excludeCredentials: existing.map((passkey) => ({ id: passkey.id, transports: passkey.transports })),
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
    const prisma = await getPrismaClient();
    await prisma.passkey.create({
        data: {
            id: registered.id,
            userId: user.id,
            publicKey: registered.publicKey,
            counter: registered.counter,
            transports: registered.transports ?? [],
            deviceType: credentialDeviceType,
            backedUp: credentialBackedUp,
        },
    });
    return success();
}
