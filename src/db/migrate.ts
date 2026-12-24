// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import path from 'node:path';

import { migrate } from 'drizzle-orm/node-postgres/migrator';

import { logger } from '@/lib/logger';

import type { Database } from '@/lib/database';


/**
 * データベースのマイグレーションを適用する。
 *
 * @param database - データベースクライアント
 */
export async function migrateDatabase(database: Database): Promise<void> {
    if (process.env.NODE_ENV !== 'production') return;
    await migrate(database, { migrationsFolder: path.join(process.cwd(), 'drizzle') });
    logger.info('Database migration completed successfully.');
}
