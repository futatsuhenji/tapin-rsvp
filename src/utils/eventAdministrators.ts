// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import 'server-only';

import { eq, inArray, or } from 'drizzle-orm';

import { eventAdministrators, eventGroupAdministrators, eventGroups, events, users } from '@/db/schema';

import type { DatabaseOrTransaction } from '@/lib/database';


/** 参加者からのメールの転送先 */
export type MailRecipient = { id: string; email: string };


/**
 * 参加者からのメールを転送する管理者を取得する。
 *
 * イベントとグループの、オーナーと管理者の全員を重複なく返す。
 * 転送先を役割などで絞り込む場合は、この関数の条件だけを変更する。
 *
 * @param database - データベースクライアントまたはトランザクション
 * @param eventId - イベントID
 * @returns 転送先の管理者
 */
export async function findForwardingRecipients(
    database: DatabaseOrTransaction,
    eventId: string,
): Promise<MailRecipient[]> {
    const eventOwner = database.select({ id: events.ownerId }).from(events).where(eq(events.id, eventId));
    const eventManagers = database
        .select({ id: eventAdministrators.userId })
        .from(eventAdministrators)
        .where(eq(eventAdministrators.eventId, eventId));
    const groupOwner = database
        .select({ id: eventGroups.ownerId })
        .from(eventGroups)
        .innerJoin(events, eq(events.groupId, eventGroups.id))
        .where(eq(events.id, eventId));
    const groupManagers = database
        .select({ id: eventGroupAdministrators.userId })
        .from(eventGroupAdministrators)
        .innerJoin(events, eq(events.groupId, eventGroupAdministrators.groupId))
        .where(eq(events.id, eventId));

    return database
        .select({ id: users.id, email: users.email })
        .from(users)
        .where(or(
            inArray(users.id, eventOwner),
            inArray(users.id, eventManagers),
            inArray(users.id, groupOwner),
            inArray(users.id, groupManagers),
        ));
}
