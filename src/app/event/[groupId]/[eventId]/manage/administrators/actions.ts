// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use server';

import { and, asc, eq } from 'drizzle-orm';
import { refresh } from 'next/cache';
import { z } from 'zod';

import { attendances, eventAdministrators, events, users } from '@/db/schema';
import { getDatabase } from '@/lib/database';
import { failure, requireEventManager, success } from '@/utils/action';

import type { ActionResult } from '@/utils/action';


export type Administrator = {
    id: string;
    name: string;
    email: string;
    role: 'owner' | 'admin';
    addedAt: string | null;
};


/**
 * イベントの管理者一覧を取得する。
 *
 * @param groupId - グループID
 * @param eventId - イベントID
 * @returns 管理者一覧（先頭はオーナー）
 */
export async function getAdministrators(groupId: string, eventId: string): Promise<Administrator[]> {
    await requireEventManager(groupId, eventId);
    const database = await getDatabase();
    const [owner] = await database
        .select({ id: users.id, name: users.name, email: users.email })
        .from(events)
        .innerJoin(users, eq(users.id, events.ownerId))
        .where(eq(events.id, eventId));
    if (!owner) throw new Error('Event not found');
    const admins = await database
        .select({
            createdAt: eventAdministrators.createdAt,
            user: { id: users.id, name: users.name, email: users.email },
        })
        .from(eventAdministrators)
        .innerJoin(users, eq(users.id, eventAdministrators.userId))
        .where(eq(eventAdministrators.eventId, eventId))
        .orderBy(asc(eventAdministrators.createdAt));

    return [
        { ...owner, role: 'owner', addedAt: null },
        // イベントの作成時にオーナーも管理者として登録されるため、重複を除く
        ...admins.filter((admin) => admin.user.id !== owner.id).map((admin) => ({
            ...admin.user,
            role: 'admin' as const,
            addedAt: admin.createdAt.toISOString(),
        })),
    ];
}


/**
 * イベントの管理者を追加する。
 *
 * @param groupId - グループID
 * @param eventId - イベントID
 * @param email - 追加するユーザーのメールアドレス
 */
export async function addAdministrator(groupId: string, eventId: string, email: string): Promise<ActionResult> {
    await requireEventManager(groupId, eventId);
    const parsedEmail = z.email().safeParse(email.trim());
    if (!parsedEmail.success) return failure('メールアドレスが正しくありません。');

    const database = await getDatabase();
    const result = await database.transaction(async (tx): Promise<ActionResult> => {
        const [event] = await tx.select({ ownerId: events.ownerId }).from(events).where(eq(events.id, eventId));
        if (!event) throw new Error('Event not found');

        const [user] = await tx.select({ id: users.id }).from(users).where(eq(users.email, parsedEmail.data));
        if (!user) return failure('ユーザーが見つかりません。');
        if (user.id === event.ownerId) return failure('オーナーはすでに管理者です。');

        const [exists] = await tx
            .select({ userId: eventAdministrators.userId })
            .from(eventAdministrators)
            .where(and(eq(eventAdministrators.eventId, eventId), eq(eventAdministrators.userId, user.id)));
        if (exists) return failure('このユーザーはすでに管理者です。');

        await tx.insert(eventAdministrators).values({ eventId, userId: user.id });

        // 管理者を attendance に登録
        await tx.insert(attendances).values({ eventId, userId: user.id }).onConflictDoNothing();

        return success();
    });
    if (result.ok) refresh();
    return result;
}


/**
 * イベントの管理者を削除する。
 *
 * @param groupId - グループID
 * @param eventId - イベントID
 * @param userId - 削除するユーザーのID
 */
export async function removeAdministrator(groupId: string, eventId: string, userId: string): Promise<ActionResult> {
    await requireEventManager(groupId, eventId);
    const database = await getDatabase();
    const result = await database.transaction(async (tx): Promise<ActionResult> => {
        const [event] = await tx.select({ ownerId: events.ownerId }).from(events).where(eq(events.id, eventId));
        if (!event) throw new Error('Event not found');
        if (userId === event.ownerId) return failure('オーナーは削除できません。');

        const deleted = await tx.delete(eventAdministrators)
            .where(and(eq(eventAdministrators.eventId, eventId), eq(eventAdministrators.userId, userId)))
            .returning({ userId: eventAdministrators.userId });
        if (deleted.length === 0) return failure('管理者が見つかりません。');

        return success();
    });
    if (result.ok) refresh();
    return result;
}
