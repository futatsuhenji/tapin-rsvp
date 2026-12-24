// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import { and, eq } from 'drizzle-orm';

import { AdministratorRole } from '@/db/enums';
import { attendances, eventAdministrators, eventGroupAdministrators, eventGroups, events } from '@/db/schema';
import { getDatabase } from '@/lib/database';
import { getStrongestRole } from '@/utils/administratorRole';


/**
 * ユーザーが特定のイベントにアクセス権を持っているか確認する。
 *
 * 役割を問わず、イベントの管理者と参加者がアクセスできる。
 *
 * @param userId - 検証するユーザーのID
 * @param eventId - 検証するイベントのID
 * @returns アクセス権を持っていれば true、そうでなければ false
 */
export async function hasEventAccessPermission(userId: string, eventId: string): Promise<boolean> {
    if (await getEventRole(userId, eventId)) return true;

    const database = await getDatabase();
    const [attendance] = await database
        .select({ userId: attendances.userId })
        .from(attendances)
        .where(and(eq(attendances.eventId, eventId), eq(attendances.userId, userId)));
    return !!attendance;
}


/**
 * イベントでのユーザーの役割を取得する。
 *
 * オーナーは常に「管理者」とする。グループの役割はグループ内のすべてのイベントに及び、
 * イベントの役割と異なる場合は強いほうを優先する。
 *
 * @param userId - 検証するユーザーのID
 * @param eventId - 検証するイベントのID
 * @returns 役割（管理者として登録されていなければ null）
 */
export async function getEventRole(userId: string, eventId: string): Promise<AdministratorRole | null> {
    const database = await getDatabase();
    const [event] = await database
        .select({ ownerId: events.ownerId, groupId: events.groupId })
        .from(events)
        .where(eq(events.id, eventId));
    if (!event) return null;
    if (event.ownerId === userId) return AdministratorRole.ADMINISTRATOR;

    const groupRole = await getEventGroupRole(userId, event.groupId);
    const [admin] = await database
        .select({ role: eventAdministrators.role })
        .from(eventAdministrators)
        .where(and(eq(eventAdministrators.eventId, eventId), eq(eventAdministrators.userId, userId)));
    return getStrongestRole([groupRole, admin?.role]);
}


/**
 * イベントグループでのユーザーの役割を取得する。オーナーは常に「管理者」とする。
 *
 * @param userId - 検証するユーザーのID
 * @param groupId - 検証するイベントグループのID
 * @returns 役割（管理者として登録されていなければ null）
 */
export async function getEventGroupRole(userId: string, groupId: string): Promise<AdministratorRole | null> {
    const database = await getDatabase();
    const [group] = await database
        .select({ ownerId: eventGroups.ownerId })
        .from(eventGroups)
        .where(eq(eventGroups.id, groupId));
    if (!group) return null;
    if (group.ownerId === userId) return AdministratorRole.ADMINISTRATOR;

    const [admin] = await database
        .select({ role: eventGroupAdministrators.role })
        .from(eventGroupAdministrators)
        .where(and(eq(eventGroupAdministrators.groupId, groupId), eq(eventGroupAdministrators.userId, userId)));
    return admin?.role ?? null;
}


/**
 * ユーザーが特定のイベントの管理権限（すべての操作ができる「管理者」の役割）を持っているか確認する。
 *
 * 受付担当・閲覧者は false となる。
 *
 * @param userId - 検証するユーザーのID
 * @param eventId - 検証するイベントのID
 * @returns 権限を持っていれば true、そうでなければ false
 */
export async function hasEventManagementPermission(userId: string, eventId: string): Promise<boolean> {
    return await getEventRole(userId, eventId) === AdministratorRole.ADMINISTRATOR;
}


/**
 * ユーザーが特定のイベントグループの管理権限（すべての操作ができる「管理者」の役割）を持っているか確認する。
 *
 * 受付担当・閲覧者は false となる。
 *
 * @param userId - 検証するユーザーのID
 * @param groupId - 検証するイベントグループのID
 * @returns 権限を持っていれば true、そうでなければ false
 */
export async function hasEventGroupManagementPermission(userId: string, groupId: string): Promise<boolean> {
    return await getEventGroupRole(userId, groupId) === AdministratorRole.ADMINISTRATOR;
}
