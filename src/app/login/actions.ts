// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use server';

import {
    generateAuthenticationOptions,
    verifyAuthenticationResponse,
} from '@simplewebauthn/server';
import { eq, sql } from 'drizzle-orm';
import { z } from 'zod';

import { passkeys, users } from '@/db/schema';
import { getDatabase } from '@/lib/database';
import { getMailTransporter } from '@/lib/nodemailer';
import { getRedisClient } from '@/lib/redis';
import { failure, success } from '@/utils/action';
import {
    consumeLoginRequestQuota,
    getEmailVerificationToken,
    issueEmailOtp,
    sanitizeRedirectPath,
    setSessionCookie,
    verifyEmailOtp,
} from '@/utils/auth';
import { getEnvironmentValueOrThrow } from '@/utils/environ';
import {
    PASSKEY_CHALLENGE_TTL_SECONDS,
    consumeChallenge,
    credentialResponseSchema,
    getRelyingParty,
} from '@/utils/passkey';

import type { AuthenticationResponseJSON, PublicKeyCredentialRequestOptionsJSON } from '@simplewebauthn/server';

import type { ActionResult } from '@/utils/action';


/**
 * メールアドレス認証メールを送信する。
 *
 * @param email - 認証するメールアドレス
 * @param redirectUrl - 認証後のリダイレクト先
 */
export async function requestEmailVerification(email: string, redirectUrl?: string): Promise<ActionResult> {
    const parsed = z.object({ email: z.email(), redirectUrl: z.string().optional() }).safeParse({ email, redirectUrl });
    if (!parsed.success) return failure('メールアドレスが正しくありません。');

    if (!(await consumeLoginRequestQuota(parsed.data.email))) {
        return failure('短時間に何度もリクエストされています。しばらく時間をおいてから再度お試しください。');
    }

    const transporter = await getMailTransporter();
    const token = await getEmailVerificationToken(parsed.data.email);
    const code = await issueEmailOtp(parsed.data.email, token);
    const verifyUrl = new URL('/api/auth/email/verify', process.env.NEXT_PUBLIC_APP_URL!);
    verifyUrl.searchParams.set('token', token);
    if (parsed.data.redirectUrl) verifyUrl.searchParams.set('redirectUrl', sanitizeRedirectPath(parsed.data.redirectUrl));

    await transporter.sendMail({
        from: `Tap'n出欠 <${await getEnvironmentValueOrThrow('SMTP_USER')}>`,
        to: parsed.data.email,
        subject: '【Tap\'n出欠】メールアドレス認証',
        html: `
            <!DOCTYPE html>
            <html lang="ja">
                <body>
                    <p>Tap'n出欠をご利用いただき、ありがとうございます。</p>
                    <p>以下のリンクをクリックして、メールアドレスの認証を完了してください。</p>
                    <p><a href="${verifyUrl.toString()}">メールアドレスを認証する</a></p>
                    <p>または、ログイン画面で以下の確認コードを入力してください。</p>
                    <p style="font-size:24px;font-weight:bold;letter-spacing:4px;">${code}</p>
                    <p>このリンクと確認コードの有効期限は5分間です。</p>
                    <p>もしこのメールに心当たりがない場合は、破棄してください。</p>
                </body>
            </html>
        `,
        text: [
            'Tap\'n出欠をご利用いただき、ありがとうございます。',
            '以下のリンクをクリックして、メールアドレスの認証を完了してください。',
            verifyUrl.toString(),
            '',
            `または、ログイン画面で確認コード「${code}」を入力してください。`,
            'このリンクと確認コードの有効期限は5分間です。',
            'もしこのメールに心当たりがない場合は、破棄してください。',
        ].join('\n'),
    });
    return success();
}


/**
 * メールアドレスに対応するユーザーを取得する。存在しなければ作成する。
 *
 * @param email - 認証済みのメールアドレス
 * @returns ユーザー
 */
async function findOrCreateUser(email: string): Promise<{ id: string; email: string }> {
    const database = await getDatabase();
    const defaultName = email.split('@', 1)[0] || 'ユーザー';
    // 既存のユーザーは変更しない（RETURNINGで既存の行を返すため、更新日時も含めて元の値のまま更新する）
    const [user] = await database.insert(users)
        .values({ email, name: defaultName })
        .onConflictDoUpdate({ target: users.email, set: { updatedAt: sql`${users.updatedAt}` } })
        .returning({ id: users.id, email: users.email });
    return user;
}


/**
 * メールで送信した確認コードでログインする。
 *
 * @param email - メールアドレス
 * @param code - 6桁の確認コード
 * @param redirectUrl - ログイン後のリダイレクト先
 * @returns ログイン後のリダイレクト先
 */
export async function loginWithEmailOtp(
    email: string,
    code: string,
    redirectUrl?: string,
): Promise<ActionResult<{ redirectUrl: string }>> {
    const parsed = z.object({ email: z.email(), code: z.string().regex(/^\d{6}$/), redirectUrl: z.string().optional() })
        .safeParse({ email, code, redirectUrl });
    if (!parsed.success) return failure('確認コードが正しくありません。');
    if (!(await verifyEmailOtp(parsed.data.email, parsed.data.code))) {
        return failure('確認コードが正しくないか、有効期限が切れています');
    }
    const user = await findOrCreateUser(parsed.data.email);
    await setSessionCookie({ id: user.id, email: user.email });
    return success({ redirectUrl: sanitizeRedirectPath(parsed.data.redirectUrl) });
}


/**
 * パスキーによるログインのオプションを生成する（ユーザー名の入力は不要: Discoverable Credential）。
 *
 * @returns 認証オプション
 */
export async function getPasskeyLoginOptions(): Promise<ActionResult<PublicKeyCredentialRequestOptionsJSON>> {
    const options = await generateAuthenticationOptions({
        rpID: getRelyingParty().id,
        userVerification: 'preferred',
    });
    const redis = await getRedisClient();
    await redis.set(`passkey-authentication:${options.challenge}`, '1', {
        expiration: { type: 'EX', value: PASSKEY_CHALLENGE_TTL_SECONDS },
    });
    return success(options);
}


/**
 * パスキーでログインする。
 *
 * @param credential - 認証器から返された資格情報
 * @param redirectUrl - ログイン後のリダイレクト先
 * @returns ログイン後のリダイレクト先
 */
export async function loginWithPasskey(
    credential: unknown,
    redirectUrl?: string,
): Promise<ActionResult<{ redirectUrl: string }>> {
    const parsed = z.object({ credential: credentialResponseSchema, redirectUrl: z.string().optional() })
        .safeParse({ credential, redirectUrl });
    if (!parsed.success) return failure('パスキーで認証できませんでした');
    const response = parsed.data.credential;

    const database = await getDatabase();
    const passkey = await database.query.passkeys.findFirst({
        where: eq(passkeys.id, response.id),
        with: { user: { columns: { id: true, email: true } } },
    });
    if (!passkey) return failure('このパスキーは登録されていません');

    const rp = getRelyingParty();
    let verification;
    try {
        verification = await verifyAuthenticationResponse({
            response: response as unknown as AuthenticationResponseJSON,
            // 発行したチャレンジのみを一度だけ受け付ける
            expectedChallenge: async (challenge) =>
                (await consumeChallenge(`passkey-authentication:${challenge}`)) !== null,
            expectedOrigin: rp.origin,
            expectedRPID: rp.id,
            credential: {
                id: passkey.id,
                publicKey: passkey.publicKey,
                counter: Number(passkey.counter),
                transports: passkey.transports ?? undefined,
            },
            requireUserVerification: false,
        });
    } catch (e) {
        console.error('Failed to verify passkey authentication', e);
        return failure('パスキーで認証できませんでした');
    }
    if (!verification.verified) return failure('パスキーで認証できませんでした');

    await database.update(passkeys)
        .set({ counter: verification.authenticationInfo.newCounter, lastUsedAt: new Date() })
        .where(eq(passkeys.id, passkey.id));
    await setSessionCookie({ id: passkey.user.id, email: passkey.user.email });
    return success({ redirectUrl: sanitizeRedirectPath(parsed.data.redirectUrl) });
}
