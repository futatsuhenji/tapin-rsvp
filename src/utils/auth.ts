// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import 'server-only';

import { createHash, randomUUID } from 'node:crypto';

import { SignJWT, jwtVerify } from 'jose';
import { cookies } from 'next/headers';

import { getRedisClient } from '@/lib/redis';
import { getEnvironmentValueOrThrow } from '@/utils/environ';

import type { JWTPayload } from 'jose';


function sha256(text: string): string {
    return createHash('sha256').update(text).digest('hex');
}


/**
 * メール認証トークンを生成し認証DBに保存する。
 *
 * @param email - 認証するメールアドレス
 * @returns メール認証トークン
 */
export async function getEmailVerificationToken(email: string): Promise<string> {
    const token = randomUUID();
    const redis = await getRedisClient();
    await redis.set(`email-verification:${sha256(token)}`, email, { expiration: { type: 'EX', value: 60 * 5 } });
    return token;
}


/**
 * メール認証トークンを検証しメールアドレスを返す。
 *
 * @param token - メール認証トークン
 * @returns トークンに紐づくメールアドレス
 */
export async function validateEmailVerificationToken(token: string): Promise<string> {
    const lua = `
        local val = redis.call('GET', KEYS[1])
        if val then
            redis.call('DEL', KEYS[1])
        end
        return val
    `;
    const redis = await getRedisClient();
    const result = await redis.eval(lua, { keys: [`email-verification:${sha256(token)}`] });
    if (typeof result === 'string') {
        return result;
    } else {
        // eslint-disable-next-line unicorn/prefer-type-error
        throw new Error('Email verification failed');
    }
}


/**
 * JWTの内容。
 */
interface JwtUserContent {
    /** ユーザーID */
    id: string;
    /** メールアドレス */
    email: string;
}


/** JWTペイロード */
type JwtPayload = JWTPayload & { // NOTE: J['exp']および['iat']を `Date` に変換する場合は1000倍する必要がある
    user: JwtUserContent,
};


/**
 * JWTを発行する。
 *
 * @param payload - JWTペイロード
 * @returns JWTとそのペイロード
 */
export async function issueJwt(content: JwtUserContent): Promise<[string, JwtPayload]> {
    const secret = new TextEncoder().encode(await getEnvironmentValueOrThrow('JWT_SECRET'));
    const now = new Date(Date.now());
    const expiresAt: Date = new Date(now.getTime() + 1000 * 60 * 60 * 24 * 3);
    const payload = {
        user: content,
    } as const satisfies JwtPayload;
    return [
        await new SignJWT(payload)
            .setProtectedHeader({ alg: 'HS256' })
            .setIssuedAt(now)
            .setExpirationTime(expiresAt)
            // 同一ユーザーに同時刻で発行しても別のトークンとなるようにする（失効管理のため）
            .setJti(randomUUID())
            .sign(secret),
        payload,
    ];
}


/**
 * 失効済みJWTを管理するキーを取得する。
 *
 * @param token - JWT
 * @returns 認証DB上のキー
 */
function getRevokedJwtKey(token: string): string {
    return `revoked-jwt:${sha256(token)}`;
}


/**
 * JWTを検証する。失効済み（ログアウト済み）のJWTは無効とする。
 *
 * @param token - JWT
 * @returns JWTペイロード
 */
export async function verifyJwt(token: string): Promise<JwtPayload> {
    const secret = new TextEncoder().encode(await getEnvironmentValueOrThrow('JWT_SECRET'));
    const { payload } = await jwtVerify(token, secret);
    const redis = await getRedisClient();
    if (await redis.exists(getRevokedJwtKey(token))) {
        throw new Error('JWT has been revoked');
    }
    return payload as unknown as JwtPayload;
}


/**
 * JWTを失効させる。失効したJWTは、本来の有効期限まで認証に使用できなくなる。
 *
 * @param token - JWT
 * @param payload - 検証済みのJWTペイロード
 */
export async function revokeJwt(token: string, payload: JwtPayload): Promise<void> {
    const remainingSeconds = (payload.exp ?? 0) - Math.floor(Date.now() / 1000);
    if (remainingSeconds <= 0) return;
    const redis = await getRedisClient();
    await redis.set(getRevokedJwtKey(token), '1', { expiration: { type: 'EX', value: remainingSeconds } });
}


/**
 * Next.jsのCookieストアからJWTペイロードを取得する。
 *
 * @returns JWTペイロード、またはnull（JWTが存在しないか検証に失敗した場合）
 */
export async function getJwtFromCookieStore(): Promise<JwtPayload | null> {
    const cookieStore = await cookies();
    const token = cookieStore.get('auth_token')?.value;
    if (token) {
        try {
            const payload = await verifyJwt(token);
            return payload;
        } catch (e) {
            console.error('JWT verification failed:', e);
            return null;
        }
    } else {
        return null;
    }
}
