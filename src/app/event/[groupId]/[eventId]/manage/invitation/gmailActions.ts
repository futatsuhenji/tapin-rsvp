// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use server';

import { eq } from 'drizzle-orm';
import { refresh } from 'next/cache';
import { z } from 'zod';

import { eventGmailSettings, gmailConnections } from '@/db/schema';
import { getDatabase } from '@/lib/database';
import { failure, requireEventManager, success } from '@/utils/action';
import { getEventGmailSetting } from '@/utils/eventGmail';
import { isGmailEnabled } from '@/utils/gmailConnection';

import type { ActionResult } from '@/utils/action';
import type { EventGmailSetting } from '@/utils/eventGmail';


/**
 * イベントの送信元のGmailを取得する。
 *
 * @param groupId - グループID
 * @param eventId - イベントID
 * @returns 送信元のGmail（Gmailを送信元にしていない場合は `null`）
 */
export async function getGmailSetting(groupId: string, eventId: string): Promise<EventGmailSetting | null> {
    await requireEventManager(groupId, eventId);
    return getEventGmailSetting(await getDatabase(), eventId);
}


/**
 * ログイン中のユーザーが連携したGmailを、イベントの送信元にする。
 *
 * 他の管理者のGmailを勝手に送信元にできないよう、連携したユーザーは指定できない。
 *
 * @param groupId - グループID
 * @param eventId - イベントID
 * @param fromName - 差出人の名前（省略した場合は既定の名前）
 */
export async function setMyGmailAsSender(groupId: string, eventId: string, fromName?: string): Promise<ActionResult> {
    const user = await requireEventManager(groupId, eventId);
    const parsed = z.string().trim().max(120).optional().safeParse(fromName);
    if (!parsed.success) return failure('差出人の名前は120文字以内で入力してください');
    if (!(await isGmailEnabled())) return failure('このサーバーではGmail連携を利用できません');

    const database = await getDatabase();
    const [connection] = await database
        .select({ googleAccountId: gmailConnections.googleAccountId, invalidatedAt: gmailConnections.invalidatedAt })
        .from(gmailConnections)
        .where(eq(gmailConnections.userId, user.id));
    if (!connection) return failure('先にGmailを連携してください');
    if (connection.invalidatedAt) return failure('Gmailの連携が切れています。連携し直してください');

    const values = {
        userId: user.id,
        googleAccountId: connection.googleAccountId,
        fromName: parsed.data || null,
    };
    await database.insert(eventGmailSettings)
        .values({ eventId, ...values })
        .onConflictDoUpdate({ target: eventGmailSettings.eventId, set: values });
    refresh();
    return success();
}


/**
 * イベントの送信元をGmailから元の設定（SMTPサーバー）に戻す。
 *
 * @param groupId - グループID
 * @param eventId - イベントID
 */
export async function clearGmailSender(groupId: string, eventId: string): Promise<ActionResult> {
    await requireEventManager(groupId, eventId);
    const database = await getDatabase();
    await database.delete(eventGmailSettings).where(eq(eventGmailSettings.eventId, eventId));
    refresh();
    return success();
}
