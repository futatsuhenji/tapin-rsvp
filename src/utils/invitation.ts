// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-FileCopyrightText: 2026 iise2xqyz <iise2xqyz@gmail.com>
// SPDX-License-Identifier: AGPL-3.0-only

import 'server-only';

import { and, eq, isNull } from 'drizzle-orm';

import { attendances } from '@/db/schema';

import type { DatabaseOrTransaction } from '@/lib/database';


/**
 * 招待メールが全参加者に送信済みか確認する。
 *
 * @param database - データベースクライアントまたはトランザクション
 * @param eventId - イベントID
 * @returns 未送信の参加者がいなければ true
 */
export async function isInvitationSent(database: DatabaseOrTransaction, eventId: string): Promise<boolean> {
    const [unsent] = await database
        .select({ userId: attendances.userId })
        .from(attendances)
        .where(and(eq(attendances.eventId, eventId), isNull(attendances.attendance)))
        .limit(1);
    return !unsent;
}
