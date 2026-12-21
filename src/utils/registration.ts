// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import 'server-only';

import { createHash, randomUUID } from 'node:crypto';

import { z } from 'zod';

import { getRedisClient } from '@/lib/redis';


const TOKEN_TTL_SECONDS = 60 * 10;

const registerPayloadSchema = z.object({
    groupId: z.cuid(),
    eventId: z.cuid(),
    email: z.email(),
    name: z.string().trim().min(1).max(120),
});

/** イベント参加登録の仮登録情報 */
export type RegisterPayload = z.infer<typeof registerPayloadSchema>;


function toRedisKey(token: string): string {
    return `event-registration:${createHash('sha256').update(token).digest('hex')}`;
}


/**
 * 仮登録トークンを発行し、仮登録情報を保存する。
 *
 * @param payload - 仮登録情報
 * @returns 仮登録トークン
 */
export async function issueRegistrationToken(payload: RegisterPayload): Promise<string> {
    const token = randomUUID();
    const redis = await getRedisClient();
    await redis.set(toRedisKey(token), JSON.stringify(payload), {
        expiration: { type: 'EX', value: TOKEN_TTL_SECONDS },
    });
    return token;
}


/**
 * 仮登録トークンを消費し、仮登録情報を返す。
 *
 * @param token - 仮登録トークン
 * @returns 仮登録情報
 */
export async function consumeRegistrationToken(token: string): Promise<RegisterPayload> {
    const lua = `
        local val = redis.call('GET', KEYS[1])
        if val then
            redis.call('DEL', KEYS[1])
        end
        return val
    `;

    const redis = await getRedisClient();
    const result = await redis.eval(lua, { keys: [toRedisKey(token)] });

    if (typeof result !== 'string') {
        throw new TypeError('Registration token is invalid or expired');
    }

    return registerPayloadSchema.parse(JSON.parse(result));
}
