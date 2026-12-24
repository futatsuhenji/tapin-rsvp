// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import { eq } from 'drizzle-orm';
import { forbidden, notFound } from 'next/navigation';

import { AdministratorRole } from '@/db/enums';
import { eventGroupAdministrators, eventGroups } from '@/db/schema';
import { getDatabase } from '@/lib/database';
import { getJwtFromCookieStore } from '@/utils/auth';


/**
 * ログイン中のユーザーがグループを管理できることを確認する（できない場合は403・404ページを表示する）。
 *
 * 許可するのは、オーナーと「管理者」の役割のみ（受付担当・閲覧者はグループの管理画面を利用できない）。
 *
 * @param groupId - グループのID
 * @returns ログイン中のユーザーとグループのオーナーのID
 */
export async function requireGroupManager(groupId: string): Promise<{ userId: string; ownerId: string }> {
    const jwt = await getJwtFromCookieStore();
    if (!jwt) forbidden();

    const database = await getDatabase();
    const group = await database.query.eventGroups.findFirst({
        where: eq(eventGroups.id, groupId),
        columns: { ownerId: true },
        with: {
            administrators: {
                where: eq(eventGroupAdministrators.userId, jwt.user.id),
                columns: { role: true },
            },
        },
    });
    if (!group) notFound();
    if (group.ownerId !== jwt.user.id && group.administrators[0]?.role !== AdministratorRole.ADMINISTRATOR) {
        forbidden();
    }
    return { userId: jwt.user.id, ownerId: group.ownerId };
}
