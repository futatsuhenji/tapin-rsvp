// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import type { AttendanceType } from '@/generated/prisma/enums';
import type { TransactionClient } from '@/lib/prisma';


/** 回答の経路 */
export type AttendanceHistorySource = 'mail' | 'web' | 'register';


/**
 * 出欠回答の変更を履歴として記録する。
 *
 * @param client - Prismaクライアント（トランザクション内で呼び出す場合はトランザクションクライアント）
 * @param entry - 記録する回答
 */
export async function recordAttendanceHistory(
    client: Pick<TransactionClient, 'attendanceHistory'>,
    entry: {
        eventId: string;
        userId: string;
        attendance: AttendanceType | null;
        comment: string | null;
        source: AttendanceHistorySource;
    },
): Promise<void> {
    await client.attendanceHistory.create({ data: entry });
}
