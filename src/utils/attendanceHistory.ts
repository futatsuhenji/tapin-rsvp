// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import { attendanceHistories } from '@/db/schema';

import type { AttendanceType } from '@/db/enums';
import type { DatabaseOrTransaction } from '@/lib/database';


/** 回答の経路 */
export type AttendanceHistorySource = 'mail' | 'web' | 'register';


/**
 * 出欠回答の変更を履歴として記録する。
 *
 * @param database - データベースクライアント（トランザクション内で呼び出す場合はトランザクション）
 * @param entry - 記録する回答
 */
export async function recordAttendanceHistory(
    database: DatabaseOrTransaction,
    entry: {
        eventId: string;
        userId: string;
        attendance: AttendanceType | null;
        comment: string | null;
        source: AttendanceHistorySource;
    },
): Promise<void> {
    await database.insert(attendanceHistories).values(entry);
}
