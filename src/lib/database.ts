// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';

import * as schema from '@/db/schema';
import { getEnvironmentValueOrThrow } from '@/utils/environ';

import type { NodePgDatabase } from 'drizzle-orm/node-postgres';


/** データベースクライアント */
export type Database = NodePgDatabase<typeof schema>;

/** トランザクション */
export type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];

/** データベースクライアントまたはトランザクション */
export type DatabaseOrTransaction = Database | Transaction;


const globalForDatabase = globalThis as unknown as {
    database?: Database;
};


/**
 * データベースクライアントを取得する。
 *
 * @returns データベースクライアント
 */
export async function getDatabase(): Promise<Database> {
    if (!globalForDatabase.database) {
        const pool = new Pool({
            connectionString: await getEnvironmentValueOrThrow('DATABASE_URL'),
        });
        globalForDatabase.database = drizzle({ client: pool, schema });
    }

    return globalForDatabase.database;
}


/** PostgreSQLのエラーコード */
export const PgErrorCode = {
    /** 一意制約違反 */
    UNIQUE_VIOLATION: '23505',
} as const;


/**
 * データベースのエラーが、指定したPostgreSQLのエラーコードであるかを判定する。
 *
 * Drizzleはドライバーのエラーを `cause` に包んで投げるため、原因をたどって判定する。
 *
 * @param error - 発生したエラー
 * @param code - PostgreSQLのエラーコード
 * @returns 指定したエラーコードであれば true
 */
export function isPgError(error: unknown, code: string): boolean {
    for (let current = error; current; current = (current as { cause?: unknown }).cause) {
        if ((current as { code?: unknown }).code === code) return true;
        if (typeof current !== 'object') break;
    }
    return false;
}
