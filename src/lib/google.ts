// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import 'server-only';

import { createHash } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';

import { decodeJwt } from 'jose';
import { z } from 'zod';

import { getEnvironmentValueOr } from '@/utils/environ';


/** Gmailでメールを送信するためのスコープ */
export const GMAIL_SEND_SCOPE = 'https://www.googleapis.com/auth/gmail.send';

/** 要求するスコープ（`openid email` は、連携したアドレスを知るために使用する） */
const SCOPES = ['openid', 'email', GMAIL_SEND_SCOPE];

const GOOGLE_ENDPOINTS = {
    authorization: 'https://accounts.google.com/o/oauth2/v2/auth',
    token: 'https://oauth2.googleapis.com/token',
    revocation: 'https://oauth2.googleapis.com/revoke',
    gmailSend: 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send',
};

const ID_TOKEN_ISSUERS = ['https://accounts.google.com', 'accounts.google.com'];

const REQUEST_TIMEOUT_MILLISECONDS = 30_000;

/** 一時的なエラーのときに、再試行するまでの待ち時間（ミリ秒） */
const RETRY_DELAYS_MILLISECONDS = [1000, 2000, 4000];


/**
 * Googleの接続先を取得する。
 *
 * 動作確認のため、開発環境に限り、環境変数 `GOOGLE_FAKE_SERVER_URL` でこのコンピューター上の
 * 偽サーバーに差し替えられる。本番環境のビルドでは、この環境変数は無視される。
 *
 * @returns 接続先
 */
export function getGoogleEndpoints(): typeof GOOGLE_ENDPOINTS {
    if (process.env.NODE_ENV === 'production') return GOOGLE_ENDPOINTS;
    const fakeServerUrl = process.env.GOOGLE_FAKE_SERVER_URL;
    if (!fakeServerUrl) return GOOGLE_ENDPOINTS;

    const { hostname, origin } = new URL(fakeServerUrl);
    if (!['localhost', '127.0.0.1'].includes(hostname)) {
        throw new Error('GOOGLE_FAKE_SERVER_URL must point to localhost');
    }
    return {
        authorization: `${origin}/authorize`,
        token: `${origin}/token`,
        revocation: `${origin}/revoke`,
        gmailSend: `${origin}/send`,
    };
}


/** OAuthクライアントの情報 */
type GoogleClient = { id: string; secret: string };


/**
 * OAuthクライアントの情報を取得する。
 *
 * @returns OAuthクライアントの情報（未設定の場合は `null`）
 */
export async function getGoogleClient(): Promise<GoogleClient | null> {
    const id = await getEnvironmentValueOr('GOOGLE_CLIENT_ID', '');
    const secret = await getEnvironmentValueOr('GOOGLE_CLIENT_SECRET', '');
    return id && secret ? { id, secret } : null;
}


async function getGoogleClientOrThrow(): Promise<GoogleClient> {
    const client = await getGoogleClient();
    if (!client) throw new Error('GOOGLE_CLIENT_ID or GOOGLE_CLIENT_SECRET is not set');
    return client;
}


/**
 * Googleの認可後の戻り先（Google Cloudに登録するリダイレクトURI）を取得する。
 *
 * @returns リダイレクトURI
 */
function getRedirectUri(): string {
    return new URL('/api/auth/google/callback', process.env.NEXT_PUBLIC_APP_URL!).href;
}


/** Googleの認可・トークンのエンドポイントが返したエラー（トークンなどの秘密情報は含めない） */
export class GoogleOAuthError extends Error {
    override name = 'GoogleOAuthError';

    /**
     * @param code - OAuthのエラーコード（`invalid_grant` など）
     * @param status - HTTPステータスコード
     */
    constructor(readonly code: string, readonly status: number) {
        super(`Google OAuth request failed: ${code} (HTTP ${status})`);
    }
}


/**
 * リクエストを送信し、一時的なエラーの場合は間隔をあけて再試行する。
 *
 * 接続エラーや時間切れは、処理されたかどうかがわからないため再試行しない。
 *
 * @param send - リクエストを送信する関数（再試行のたびに呼び出す）
 * @param isRetryable - 応答が一時的なエラーかを判定する関数
 * @returns 最後の応答
 */
export async function fetchWithRetry(
    send: () => Promise<Response>,
    isRetryable: (response: Response) => boolean | Promise<boolean>,
): Promise<Response> {
    let response = await send();
    for (const delay of RETRY_DELAYS_MILLISECONDS) {
        if (!(await isRetryable(response))) break;
        // 並列に送信している処理の再試行が重ならないよう、待ち時間をばらつかせる
        await sleep(delay + Math.random() * 500); // eslint-disable-line sonarjs/pseudo-random
        response = await send();
    }
    return response;
}


async function postForm(url: string, body: Record<string, string>): Promise<Response> {
    return fetchWithRetry(
        () => fetch(url, {
            method: 'POST',
            body: new URLSearchParams(body),
            cache: 'no-store',
            redirect: 'error',
            signal: AbortSignal.timeout(REQUEST_TIMEOUT_MILLISECONDS),
        }),
        ({ status }) => status === 429 || status >= 500,
    );
}


async function toOAuthError(response: Response): Promise<GoogleOAuthError> {
    const parsed = z.object({ error: z.string() }).safeParse(await response.json().catch(() => null));
    return new GoogleOAuthError(parsed.success ? parsed.data.error : 'unknown_error', response.status);
}


/**
 * Googleの認可画面のURLを組み立てる。
 *
 * @param options - `state`、`nonce`、PKCEの `codeVerifier`
 * @returns 認可画面のURL
 */
export async function buildAuthorizationUrl({ state, nonce, codeVerifier }: {
    state: string;
    nonce: string;
    codeVerifier: string;
}): Promise<string> {
    const { id } = await getGoogleClientOrThrow();
    const url = new URL(getGoogleEndpoints().authorization);
    url.search = new URLSearchParams({
        client_id: id,
        redirect_uri: getRedirectUri(),
        response_type: 'code',
        scope: SCOPES.join(' '),
        access_type: 'offline',
        // 連携し直したときにもリフレッシュトークンを受け取れるよう、毎回同意を求める
        prompt: 'consent select_account',
        state,
        nonce,
        code_challenge: createHash('sha256').update(codeVerifier).digest('base64url'),
        code_challenge_method: 'S256',
    }).toString();
    return url.href;
}


/** 認可コードと引き換えに受け取った情報 */
export type GoogleAuthorization = {
    refreshToken: string | null;
    scopes: string[];
    /** GoogleアカウントのID */
    accountId: string;
    email: string;
};


/**
 * 認可コードをトークンと引き換える。
 *
 * @param options - 認可コードと、認可の開始時に生成した `nonce`・`codeVerifier`
 * @returns リフレッシュトークンと、連携したアカウントの情報
 */
export async function exchangeAuthorizationCode({ code, nonce, codeVerifier }: {
    code: string;
    nonce: string;
    codeVerifier: string;
}): Promise<GoogleAuthorization> {
    const client = await getGoogleClientOrThrow();
    const response = await postForm(getGoogleEndpoints().token, {
        grant_type: 'authorization_code',
        client_id: client.id,
        client_secret: client.secret,
        redirect_uri: getRedirectUri(),
        code,
        code_verifier: codeVerifier,
    });
    if (!response.ok) throw await toOAuthError(response);

    const token = z.object({
        refresh_token: z.string().optional(),
        scope: z.string(),
        id_token: z.string(),
    }).parse(await response.json());

    // IDトークンはGoogleのトークンエンドポイントからTLSで直接受け取るため、署名の検証は省略できる
    // https://developers.google.com/identity/openid-connect/openid-connect#validatinganidtoken
    const claims = z.object({
        iss: z.enum(ID_TOKEN_ISSUERS),
        aud: z.literal(client.id),
        exp: z.number().min(Date.now() / 1000),
        nonce: z.literal(nonce),
        sub: z.string().min(1),
        email: z.email(),
        email_verified: z.union([z.literal(true), z.literal('true')]),
    }).parse(decodeJwt(token.id_token));

    return {
        refreshToken: token.refresh_token ?? null,
        scopes: token.scope.split(' '),
        accountId: claims.sub,
        email: claims.email,
    };
}


/**
 * リフレッシュトークンを使って、アクセストークンを取得する。
 *
 * @param refreshToken - リフレッシュトークン
 * @returns アクセストークン
 */
export async function requestAccessToken(refreshToken: string): Promise<string> {
    const client = await getGoogleClientOrThrow();
    const response = await postForm(getGoogleEndpoints().token, {
        grant_type: 'refresh_token',
        client_id: client.id,
        client_secret: client.secret,
        refresh_token: refreshToken,
    });
    if (!response.ok) throw await toOAuthError(response);
    return z.object({ access_token: z.string() }).parse(await response.json()).access_token;
}


/**
 * トークンを取り消す。すでに無効なトークンの場合は、取り消し済みとみなす。
 *
 * Googleの仕様により、同じGoogleアカウントに対するこのアプリの許可がすべて取り消される。
 *
 * @param token - リフレッシュトークン
 */
export async function revokeToken(token: string): Promise<void> {
    const response = await postForm(getGoogleEndpoints().revocation, { token });
    if (response.ok) return;
    const error = await toOAuthError(response);
    if (error.code !== 'invalid_token') throw error;
}
