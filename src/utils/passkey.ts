// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import 'server-only';

import { z } from 'zod';

import { getRedisClient } from '@/lib/redis';


/** 登録・認証のチャレンジの有効期間（秒） */
export const PASSKEY_CHALLENGE_TTL_SECONDS = 60 * 5;


/**
 * WebAuthnの依拠当事者（Relying Party）の設定を取得する。
 *
 * @returns 依拠当事者の名前・ID（ホスト名）・オリジン
 */
export function getRelyingParty(): { name: string; id: string; origin: string } {
    const appUrl = new URL(process.env.NEXT_PUBLIC_APP_URL!);
    return { name: 'Tap\'n出欠', id: appUrl.hostname, origin: appUrl.origin };
}


/**
 * 保存しておいたチャレンジを取り出す（一度しか使用できない）。
 *
 * @param key - 認証DB上のキー
 * @returns チャレンジ（存在しなければ null）
 */
export async function consumeChallenge(key: string): Promise<string | null> {
    const redis = await getRedisClient();
    return redis.getDel(key);
}


/** クライアントから受け取るWebAuthnの資格情報 */
export const credentialResponseSchema = z.object({
    id: z.string().min(1),
    rawId: z.string().min(1),
    type: z.literal('public-key'),
    response: z.record(z.string(), z.unknown()),
    clientExtensionResults: z.record(z.string(), z.unknown()).optional(),
    authenticatorAttachment: z.string().optional(),
});
