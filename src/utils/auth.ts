// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import 'server-only';

import { createHash, createHmac, randomInt, randomUUID } from 'node:crypto';

import { SignJWT, jwtVerify } from 'jose';
import { cookies } from 'next/headers';

import { getRedisClient } from '@/lib/redis';
import { getEnvironmentValueOrThrow } from '@/utils/environ';

import type { JWTPayload } from 'jose';


/** メール認証（リンク・ワンタイムパスワード）の有効期間（秒） */
const EMAIL_VERIFICATION_TTL_SECONDS = 60 * 5;

/** メールのワンタイムパスワードを試行できる回数 */
const EMAIL_OTP_MAX_ATTEMPTS = 5;

/** 同一メールアドレスに対してログインメールを送信できる回数（`LOGIN_REQUEST_WINDOW_SECONDS` あたり） */
const LOGIN_REQUEST_LIMIT = 5;
const LOGIN_REQUEST_WINDOW_SECONDS = 60 * 15;

/** ログインセッションの有効期間（ミリ秒） */
const SESSION_TTL_MILLISECONDS = 1000 * 60 * 60 * 24 * 3;


function sha256(text: string): string {
    return createHash('sha256').update(text).digest('hex');
}


function getEmailOtpKey(email: string): string {
    return `email-otp:${sha256(email.toLowerCase())}`;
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
    await redis.set(`email-verification:${sha256(token)}`, email, {
        expiration: { type: 'EX', value: EMAIL_VERIFICATION_TTL_SECONDS },
    });
    return token;
}


/**
 * メール認証用のワンタイムパスワード（6桁の数字）を生成し認証DBに保存する。
 *
 * ワンタイムパスワードとメール認証トークン（リンク）はいずれか一方を使用すると、もう一方も無効になる。
 *
 * @param email - 認証するメールアドレス
 * @param verificationToken - 同じメールで送信するメール認証トークン
 * @returns ワンタイムパスワード
 */
export async function issueEmailOtp(email: string, verificationToken: string): Promise<string> {
    const code = randomInt(0, 1_000_000).toString().padStart(6, '0');
    const redis = await getRedisClient();
    const key = getEmailOtpKey(email);
    await redis.del(key);
    await redis.hSet(key, {
        code: await hashOtp(code),
        attempts: '0',
        tokenKey: `email-verification:${sha256(verificationToken)}`,
    });
    await redis.expire(key, EMAIL_VERIFICATION_TTL_SECONDS);
    return code;
}


/**
 * ワンタイムパスワードのハッシュを計算する。桁数が少ないため、秘密鍵付きのハッシュ（HMAC）とする。
 *
 * @param code - ワンタイムパスワード
 * @returns ハッシュ
 */
async function hashOtp(code: string): Promise<string> {
    return createHmac('sha256', await getEnvironmentValueOrThrow('JWT_SECRET')).update(code).digest('hex');
}


/**
 * メール認証用のワンタイムパスワードを検証する。
 *
 * 試行回数が上限を超えた場合はワンタイムパスワードを無効にする。
 * 検証に成功した場合は、同じメールで送信したメール認証トークン（リンク）も無効にする。
 *
 * @param email - 認証するメールアドレス
 * @param code - 入力されたワンタイムパスワード
 * @returns 検証に成功すれば true
 */
export async function verifyEmailOtp(email: string, code: string): Promise<boolean> {
    const lua = `
        local hashed = redis.call('HGET', KEYS[1], 'code')
        if not hashed then
            return 0
        end
        local attempts = redis.call('HINCRBY', KEYS[1], 'attempts', 1)
        if attempts > tonumber(ARGV[2]) then
            redis.call('DEL', KEYS[1])
            return 0
        end
        if hashed ~= ARGV[1] then
            return 0
        end
        local tokenKey = redis.call('HGET', KEYS[1], 'tokenKey')
        redis.call('DEL', KEYS[1])
        if tokenKey then
            redis.call('DEL', tokenKey)
        end
        return 1
    `;
    const redis = await getRedisClient();
    const result = await redis.eval(lua, {
        keys: [getEmailOtpKey(email)],
        arguments: [await hashOtp(code), String(EMAIL_OTP_MAX_ATTEMPTS)],
    });
    return result === 1;
}


/**
 * ログインメールの送信回数を記録し、上限に達していないかを確認する。
 *
 * @param email - 送信先のメールアドレス
 * @returns 送信してよければ true
 */
export async function consumeLoginRequestQuota(email: string): Promise<boolean> {
    const redis = await getRedisClient();
    const key = `login-request:${sha256(email.toLowerCase())}`;
    const count = await redis.incr(key);
    if (count === 1) await redis.expire(key, LOGIN_REQUEST_WINDOW_SECONDS);
    return count <= LOGIN_REQUEST_LIMIT;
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
        // リンクで認証した場合は、同じメールで送信したワンタイムパスワードを無効にする
        await redis.del(getEmailOtpKey(result));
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
    const expiresAt: Date = new Date(now.getTime() + SESSION_TTL_MILLISECONDS);
    const payload = {
        user: content,
    } as const satisfies JwtPayload;
    const token = await new SignJWT(payload)
        .setProtectedHeader({ alg: 'HS256' })
        .setIssuedAt(now)
        .setExpirationTime(expiresAt)
        // 同一ユーザーに同時刻で発行しても別のトークンとなるようにする（失効管理のため）
        .setJti(randomUUID())
        .sign(secret);
    // jose は渡したペイロードを複製して署名するため、発行日時と有効期限を戻り値にも反映する
    return [
        token,
        { ...payload, iat: Math.floor(now.getTime() / 1000), exp: Math.floor(expiresAt.getTime() / 1000) },
    ];
}


/**
 * ログインセッション（JWT）を発行し、Cookieに保存する。
 *
 * Server ActionおよびRoute Handlerから呼び出せる。
 *
 * @param content - ログインするユーザー
 */
export async function setSessionCookie(content: JwtUserContent): Promise<void> {
    const [jwt, payload] = await issueJwt(content);
    const cookieStore = await cookies();
    cookieStore.set('auth_token', jwt, {
        expires: new Date(payload.exp! * 1000),
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'strict',
        priority: 'high',
    });
}


/**
 * ログイン後のリダイレクト先を検証する。
 *
 * オープンリダイレクトを防ぐため、同一オリジン内のパスのみを許可する。
 *
 * @param value - 指定されたリダイレクト先
 * @param fallback - 許可されない場合のリダイレクト先
 * @returns リダイレクト先のパス
 */
export function sanitizeRedirectPath(value: string | null | undefined, fallback = '/mypage'): string {
    if (!value || !value.startsWith('/') || value.startsWith('//') || value.includes('\\')) return fallback;
    try {
        const base = 'http://localhost';
        const url = new URL(value, base);
        return url.origin === base ? `${url.pathname}${url.search}${url.hash}` : fallback;
    } catch {
        return fallback;
    }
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
