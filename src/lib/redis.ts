import { createClient } from 'redis';

import { getEnvironmentValueOr, getEnvironmentValueOrThrow } from '@/utils/environ';

import type { RedisClientType } from 'redis';


const globalForRedis = globalThis as unknown as { redis: RedisClientType };


/**
 * 認証DB（Valkey）の接続先URLを取得する。
 *
 * Valkey は Redis とプロトコル互換のため、クライアントには引き続き `redis` パッケージを使用する。
 * 移行前の設定との互換性のため、`VALKEY_URL` が未設定の場合は `REDIS_URL` を使用する。
 *
 * @returns 接続先URL
 */
async function getValkeyUrl(): Promise<string> {
    const url = await getEnvironmentValueOr('VALKEY_URL', '');
    return url || await getEnvironmentValueOrThrow('REDIS_URL');
}


export async function getRedisClient(): Promise<RedisClientType> {
    if (!globalForRedis.redis) {
        globalForRedis.redis = await createClient({ url: await getValkeyUrl() })
            .on('error', async (e) => {
                console.error('Valkey Client Error:', e);
            })
            .connect() as RedisClientType; // XXX: 戻り値の型をキャスト
    }
    return globalForRedis.redis;
}
