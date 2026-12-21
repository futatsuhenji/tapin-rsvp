// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import { and, eq } from 'drizzle-orm';

import { attendances, eventAdministrators, eventGroupAdministrators, eventGroups, events } from '@/db/schema';
import { getDatabase } from '@/lib/database';


/**
 * ユーザーが特定のイベントにアクセス権を持っているか確認する。
 *
 * @param userId - 検証するユーザーのID
 * @param eventId - 検証するイベントのID
 * @returns アクセス権を持っていれば true、そうでなければ false
 */
export async function hasEventAccessPermission(userId: string, eventId: string): Promise<boolean> {
    if (await hasEventManagementPermission(userId, eventId)) return true;

    const database = await getDatabase();
    const [attendance] = await database
        .select({ userId: attendances.userId })
        .from(attendances)
        .where(and(eq(attendances.eventId, eventId), eq(attendances.userId, userId)));
    return !!attendance;
}


/**
 * ユーザーが特定のイベントの管理権限を持っているか確認する。
 *
 * @param userId - 検証するユーザーのID
 * @param eventId - 検証するイベントのID
 * @returns 権限を持っていれば true、そうでなければ false
 */
export async function hasEventManagementPermission(userId: string, eventId: string): Promise<boolean> {
    const database = await getDatabase();
    const [event] = await database
        .select({ ownerId: events.ownerId, groupId: events.groupId })
        .from(events)
        .where(eq(events.id, eventId));
    if (event?.ownerId === userId) {
        return true;
    }
    if (event?.groupId && (await hasEventGroupManagementPermission(userId, event.groupId))) {
        return true;
    }
    const [admin] = await database
        .select({ userId: eventAdministrators.userId })
        .from(eventAdministrators)
        .where(and(eq(eventAdministrators.eventId, eventId), eq(eventAdministrators.userId, userId)));
    return !!admin;
}


/** * ユーザーが特定のイベントグループの管理権限を持っているか確認する。
 *
 * @param userId - 検証するユーザーのID
 * @param groupId - 検証するイベントグループのID
 * @returns 権限を持っていれば true、そうでなければ false
 */
export async function hasEventGroupManagementPermission(userId: string, groupId: string): Promise<boolean> {
    const database = await getDatabase();
    const [group] = await database
        .select({ ownerId: eventGroups.ownerId })
        .from(eventGroups)
        .where(eq(eventGroups.id, groupId));
    if (group?.ownerId === userId) {
        return true;
    }
    const [admin] = await database
        .select({ userId: eventGroupAdministrators.userId })
        .from(eventGroupAdministrators)
        .where(and(eq(eventGroupAdministrators.groupId, groupId), eq(eventGroupAdministrators.userId, userId)));
    return !!admin;
}
