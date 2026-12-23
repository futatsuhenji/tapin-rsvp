// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import 'server-only';

import { and, eq, ne } from 'drizzle-orm';

import { DirectMailForwarding } from '@/db/enums';
import { directMails } from '@/db/schema';

import type { DatabaseOrTransaction } from '@/lib/database';


/** 参加者から届き、まだどの管理者も読んでいないメッセージの条件（不在通知などの自動送信メールは含めない） */
export const isUnreadMessage = and(
    eq(directMails.isReceived, true),
    eq(directMails.isMailOpened, false),
    ne(directMails.forwarding, DirectMailForwarding.AUTOMATIC),
);


/**
 * イベントの未読のメッセージを数える。
 *
 * @param database - データベースクライアントまたはトランザクション
 * @param eventId - イベントID
 * @returns 未読のメッセージの数
 */
export async function countUnreadMessages(database: DatabaseOrTransaction, eventId: string): Promise<number> {
    return database.$count(directMails, and(eq(directMails.eventId, eventId), isUnreadMessage));
}
