// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import 'server-only';

import { createHash, randomBytes } from 'node:crypto';

import { and, eq } from 'drizzle-orm';
import { z } from 'zod';

import { gmailConnections } from '@/db/schema';
import { getDatabase } from '@/lib/database';
import { decryptText, encryptText, hasEncryptionKey } from '@/lib/encryption';
import {
    GMAIL_SEND_SCOPE,
    GoogleOAuthError,
    buildAuthorizationUrl,
    exchangeAuthorizationCode,
    getGoogleClient,
    requestAccessToken,
    revokeToken,
} from '@/lib/google';
import { getRedisClient } from '@/lib/redis';
import { MailSenderUnavailableError } from '@/utils/mailSenderError';

import type { GoogleAuthorization } from '@/lib/google';
import type { GmailConnectResult } from '@/utils/gmailConnectResult';


/** Googleの認可画面を開いてから戻るまでの有効期間（秒） */
const AUTHORIZATION_TTL_SECONDS = 60 * 10;

/** ログインセッション（JWTのペイロード） */
type Session = { user: { id: string }; jti?: string };

const pendingAuthorizationSchema = z.object({
    userId: z.string(),
    sessionId: z.string(),
    nonce: z.string(),
    codeVerifier: z.string(),
    redirectPath: z.string(),
});


/** 画面に表示するGmail連携の状態 */
export type GmailConnection = {
    email: string;
    /** 失効しており、連携し直す必要があるか */
    isInvalidated: boolean;
    connectedAt: string;
};


/**
 * Gmail連携を利用できるか（必要な環境変数が設定されているか）を確認する。
 *
 * @returns 利用できれば true
 */
export async function isGmailEnabled(): Promise<boolean> {
    return (await getGoogleClient()) !== null && await hasEncryptionKey();
}


function getPendingAuthorizationKey(state: string): string {
    return `gmail-authorization:${createHash('sha256').update(state).digest('hex')}`;
}


function getEncryptionContext(userId: string): string {
    return `gmail-refresh-token:${userId}`;
}


/**
 * Gmailの連携を開始する。
 *
 * @param session - ログイン中のセッション（同じセッションでのみ連携を完了できる）
 * @param redirectPath - 連携後に戻るパス（検証済みのサイト内のパス）
 * @returns Googleの認可画面のURL
 */
export async function startGmailAuthorization(session: Session, redirectPath: string): Promise<string> {
    const state = randomBytes(32).toString('base64url');
    const nonce = randomBytes(32).toString('base64url');
    const codeVerifier = randomBytes(32).toString('base64url');
    const pending: z.infer<typeof pendingAuthorizationSchema> = {
        userId: session.user.id,
        sessionId: session.jti ?? '',
        nonce,
        codeVerifier,
        redirectPath,
    };
    const redis = await getRedisClient();
    await redis.set(getPendingAuthorizationKey(state), JSON.stringify(pending), {
        expiration: { type: 'EX', value: AUTHORIZATION_TTL_SECONDS },
    });
    return buildAuthorizationUrl({ state, nonce, codeVerifier });
}


/**
 * Gmailの連携を完了する。
 *
 * @param session - ログイン中のセッション
 * @param response - Googleから渡されたパラメーター
 * @returns 連携の結果と、戻り先のパス（連携の開始を確認できない場合は `null`）
 */
export async function completeGmailAuthorization(
    session: Session,
    { state, code, error }: { state: string | null; code: string | null; error: string | null },
): Promise<{ result: GmailConnectResult; redirectPath: string | null }> {
    if (!state) return { result: 'expired', redirectPath: null };
    // stateは1度しか使えないよう、取得と同時に削除する
    const redis = await getRedisClient();
    const stored = await redis.getDel(getPendingAuthorizationKey(state));
    if (!stored) return { result: 'expired', redirectPath: null };
    const pending = pendingAuthorizationSchema.parse(JSON.parse(stored));
    if (pending.userId !== session.user.id || pending.sessionId !== (session.jti ?? '')) {
        return { result: 'expired', redirectPath: null };
    }

    const { redirectPath, nonce, codeVerifier } = pending;
    if (error || !code) {
        return { result: error === 'access_denied' ? 'cancelled' : 'failed', redirectPath };
    }
    try {
        const authorization = await exchangeAuthorizationCode({ code, nonce, codeVerifier });
        // Googleの画面では、スコープごとに許可を外せる
        if (!authorization.scopes.includes(GMAIL_SEND_SCOPE)) return { result: 'scopeMissing', redirectPath };
        if (!authorization.refreshToken) throw new Error('Google did not return a refresh token');
        await saveGmailConnection(session.user.id, authorization, authorization.refreshToken);
        return { result: 'connected', redirectPath };
    } catch (e) {
        console.error('Failed to connect Gmail:', e);
        return { result: 'failed', redirectPath };
    }
}


/**
 * 保存したリフレッシュトークンを、Google側で取り消す。
 *
 * @param userId - 連携したユーザーのID
 * @param encryptedToken - 暗号化したリフレッシュトークン
 * @returns 取り消せたら true
 */
async function revokeStoredToken(userId: string, encryptedToken: string): Promise<boolean> {
    try {
        await revokeToken(await decryptText(encryptedToken, getEncryptionContext(userId)));
        return true;
    } catch (e) {
        console.error('Failed to revoke Google token:', e);
        return false;
    }
}


async function saveGmailConnection(
    userId: string,
    { accountId, email }: GoogleAuthorization,
    refreshToken: string,
): Promise<void> {
    const values = {
        googleAccountId: accountId,
        email,
        refreshToken: await encryptText(refreshToken, getEncryptionContext(userId)),
        connectedAt: new Date(),
        invalidatedAt: null,
    };
    const database = await getDatabase();
    const previous = await database.transaction(async (tx) => {
        const [existing] = await tx.select()
            .from(gmailConnections)
            .where(eq(gmailConnections.userId, userId))
            .for('update');
        await tx.insert(gmailConnections)
            .values({ userId, ...values })
            .onConflictDoUpdate({ target: gmailConnections.userId, set: values });
        return existing;
    });
    // 別のアカウントに変えた場合は、以前のアカウントの許可を取り消す。
    // 同じアカウントの場合に取り消すと、いま受け取った許可まで取り消されるため、何もしない。
    if (previous && previous.googleAccountId !== accountId) await revokeStoredToken(userId, previous.refreshToken);
}


/**
 * ユーザーのGmail連携の状態を取得する。トークンは返さない。
 *
 * @param userId - ユーザーID
 * @returns Gmail連携の状態（連携していない場合は `null`）
 */
export async function getGmailConnection(userId: string): Promise<GmailConnection | null> {
    const database = await getDatabase();
    const [connection] = await database
        .select({
            email: gmailConnections.email,
            invalidatedAt: gmailConnections.invalidatedAt,
            connectedAt: gmailConnections.connectedAt,
        })
        .from(gmailConnections)
        .where(eq(gmailConnections.userId, userId));
    if (!connection) return null;
    return {
        email: connection.email,
        isInvalidated: connection.invalidatedAt !== null,
        connectedAt: connection.connectedAt.toISOString(),
    };
}


/**
 * ユーザーのGmail連携を解除する。
 *
 * Google側でトークンを取り消せなかった場合も、保存した値は削除する。
 *
 * @param userId - ユーザーID
 * @returns Google側でも取り消せたか（連携していない場合は `null`）
 */
export async function removeGmailConnection(userId: string): Promise<{ revoked: boolean } | null> {
    const database = await getDatabase();
    const [deleted] = await database.delete(gmailConnections)
        .where(eq(gmailConnections.userId, userId))
        .returning({ refreshToken: gmailConnections.refreshToken });
    if (!deleted) return null;
    return { revoked: await revokeStoredToken(userId, deleted.refreshToken) };
}


/**
 * 保存したリフレッシュトークンを使って、アクセストークンを取得する。
 *
 * 連携が失効していた場合は、そのことを記録する。
 *
 * @param userId - 連携したユーザーのID
 * @param encryptedToken - 暗号化したリフレッシュトークン
 * @returns アクセストークン
 * @throws 連携が失効しているなど、連携し直す必要がある場合は `MailSenderUnavailableError` を投げる
 */
export async function getGmailAccessToken(userId: string, encryptedToken: string): Promise<string> {
    let refreshToken;
    try {
        refreshToken = await decryptText(encryptedToken, getEncryptionContext(userId));
    } catch (e) {
        console.error('Failed to decrypt Google refresh token:', e);
        throw new MailSenderUnavailableError('Gmailの連携情報を読み取れません。Gmailを連携し直してください');
    }

    try {
        return await requestAccessToken(refreshToken);
    } catch (e) {
        console.error('Failed to refresh Google access token:', e);
        if (!(e instanceof GoogleOAuthError) || e.code !== 'invalid_grant') {
            throw new MailSenderUnavailableError('Googleに接続できませんでした。時間をおいて送信してください');
        }
        // 確認中に連携し直していた場合に、新しい連携を失効扱いにしないよう、トークンも条件に含める
        const database = await getDatabase();
        await database.update(gmailConnections)
            .set({ invalidatedAt: new Date() })
            .where(and(eq(gmailConnections.userId, userId), eq(gmailConnections.refreshToken, encryptedToken)));
        throw new MailSenderUnavailableError(GMAIL_INVALIDATED_MESSAGE);
    }
}


/** Gmail連携が失効しているときに表示するメッセージ */
export const GMAIL_INVALIDATED_MESSAGE = '送信元のGmailの連携が切れています。Gmailを連携し直すか、送信元を変更してください';
