// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use server';

import {
    generateRegistrationOptions,
    verifyRegistrationResponse,
} from '@simplewebauthn/server';
import { and, asc, eq, sql } from 'drizzle-orm';
import { refresh } from 'next/cache';
import { cookies } from 'next/headers';
import { z } from 'zod';

import { passkeys, users } from '@/db/schema';
import { PgErrorCode, getDatabase, isPgError } from '@/lib/database';
import { logger } from '@/lib/logger';
import { getDefaultMailFrom, getMailTransporter } from '@/lib/nodemailer';
import { getRedisClient } from '@/lib/redis';
import { failure, requireUser, success } from '@/utils/action';
import {
    consumeEmailChangeOtp,
    consumeLoginRequestQuota,
    issueEmailChangeOtp,
    setSessionCookie,
} from '@/utils/auth';
import { buildEmailChangeMail, buildEmailChangedMail } from '@/utils/mailTemplates';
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


/**
 * メールアドレスの変更を申し込む。変更後のアドレスに確認コードを送信する。
 *
 * @param email - 変更後のメールアドレス
 */
export async function requestEmailChange(email: string): Promise<ActionResult> {
    const user = await requireUser();
    const parsed = z.email().safeParse(email);
    if (!parsed.success) return failure('メールアドレスが正しくありません');

    const database = await getDatabase();
    const [current] = await database.select({ email: users.email }).from(users).where(eq(users.id, user.id));
    if (!current) return failure('ユーザーが見つかりません');
    if (current.email.toLowerCase() === parsed.data.toLowerCase()) return failure('現在のメールアドレスと同じです');
    if (!(await consumeLoginRequestQuota(parsed.data))) {
        return failure('短時間に何度もリクエストされています。しばらく時間をおいてから再度お試しください。');
    }

    // 他人の登録の有無が分からないよう、使用済みのアドレスかどうかは、所有者であることを確認した後に伝える
    const transporter = await getMailTransporter();
    await transporter.sendMail({
        from: await getDefaultMailFrom(),
        to: parsed.data,
        subject: '【Tap\'n出欠】メールアドレスの変更',
        ...buildEmailChangeMail({ code: await issueEmailChangeOtp(user.id, parsed.data) }),
    });
    return success();
}


/**
 * 確認コードを検証し、メールアドレスを変更する。
 *
 * @param code - 変更後のアドレスに送信した確認コード
 */
export async function confirmEmailChange(code: string): Promise<ActionResult> {
    const user = await requireUser();
    const parsed = z.string().regex(/^\d{6}$/).safeParse(code);
    const email = parsed.success ? await consumeEmailChangeOtp(user.id, parsed.data) : null;
    if (!email) return failure('確認コードが正しくないか、有効期限が切れています');

    const database = await getDatabase();
    let previousEmail: string | null;
    try {
        previousEmail = await database.transaction(async (tx) => {
            const [current] = await tx
                .select({ email: users.email })
                .from(users)
                .where(eq(users.id, user.id))
                .for('update');
            if (!current) return null;
            await tx.update(users)
                .set({
                    email,
                    // 名前が未登録の場合は名前がメールアドレスになっているため、合わせて変更する
                    name: sql`case when lower(trim(${users.name})) = lower(${current.email}) then ${email} else ${users.name} end`,
                })
                .where(eq(users.id, user.id));
            return current.email;
        });
    } catch (e) {
        if (isPgError(e, PgErrorCode.UNIQUE_VIOLATION)) return failure('このメールアドレスはすでに使用されています');
        throw e;
    }
    if (previousEmail === null) return failure('ユーザーが見つかりません');

    // セッションに含まれるメールアドレスを更新する
    await setSessionCookie({ id: user.id, email });
    try {
        const transporter = await getMailTransporter();
        await transporter.sendMail({
            from: await getDefaultMailFrom(),
            to: previousEmail,
            subject: '【Tap\'n出欠】メールアドレスを変更しました',
            ...buildEmailChangedMail(),
        });
    } catch (e) {
        // 変更前のアドレスは使えなくなっている場合があるため、通知に失敗しても変更は成功とする
        logger.error({ err: e }, 'Failed to notify the previous email address');
    }

    refresh();
    return success();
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
        logger.error({ err: e }, 'Failed to verify passkey registration');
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
