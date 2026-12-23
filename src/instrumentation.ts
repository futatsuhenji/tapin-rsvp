// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * サーバーの起動時に、リクエストを受け付ける前に実行する。
 */
export async function register(): Promise<void> {
    if (process.env.NEXT_RUNTIME !== 'nodejs') return;

    // データベースのマイグレーションを適用する
    const { getDatabase } = await import('@/lib/database');
    const { migrateDatabase } = await import('@/db/migrate');
    await migrateDatabase(await getDatabase());

    // 自動リマインドの送信を開始する
    const { startReminderScheduler } = await import('@/utils/reminderScheduler');
    startReminderScheduler();
}
