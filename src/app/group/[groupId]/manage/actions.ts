// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use server';

import { and, eq, sql } from 'drizzle-orm';
import { refresh } from 'next/cache';
import { notFound } from 'next/navigation';
import { z } from 'zod';

import { requireGroupManager } from './authorization';
import { AdministratorRole } from '@/db/enums';
import {
    attendances,
    eventAdministrators,
    eventGroupAdministrators,
    eventGroupParticipantExclusions,
    eventGroups,
    events,
    users,
} from '@/db/schema';
import { getDatabase } from '@/lib/database';
import { failure, success } from '@/utils/action';
import { parseDateTimeInputValue } from '@/utils/dateTime';
import { getGroupParticipants } from '@/utils/groupParticipants';

import type { ActionResult } from '@/utils/action';


export type Administrator = {
    id: string;
    name: string;
    email: string;
    isOwner: boolean;
    role: AdministratorRole;
    addedAt: string | null;
};

export type EventForm = {
    name: string;
    description: string;
    place: string;
    mapUrl: string;
    allowVisitorListSharing: boolean;
    registrationEndsAt: string; // datetime-local
    startsAt: string; // datetime-local
    endsAt: string; // datetime-local
};


export async function updateGroup(groupId: string, name: string, description: string): Promise<void> {
    await requireGroupManager(groupId);
    const trimmedName = name.trim();
    if (!trimmedName) throw new Error('グループ名を入力してください');

    const database = await getDatabase();
    await database.update(eventGroups)
        .set({ name: trimmedName, description: description.trim() || null })
        .where(eq(eventGroups.id, groupId));
}

export async function addAdministrator(
    groupId: string,
    email: string,
    role: AdministratorRole,
): Promise<Administrator> {
    await requireGroupManager(groupId);
    const parsedEmail = z.email().safeParse(email.trim());
    if (!parsedEmail.success) throw new Error('メールアドレスが正しくありません');
    const parsedRole = z.enum(AdministratorRole).safeParse(role);
    if (!parsedRole.success) throw new Error('役割が正しくありません');

    const database = await getDatabase();
    const [group] = await database.select({ ownerId: eventGroups.ownerId }).from(eventGroups).where(eq(eventGroups.id, groupId));
    if (!group) notFound();
    const [user] = await database
        .select({ id: users.id, name: users.name, email: users.email })
        .from(users)
        .where(eq(users.email, parsedEmail.data));
    if (!user) throw new Error('ユーザーが見つかりません');
    if (user.id === group.ownerId) throw new Error('オーナーはすでに管理者です');

    const [existing] = await database
        .select({ userId: eventGroupAdministrators.userId })
        .from(eventGroupAdministrators)
        .where(and(eq(eventGroupAdministrators.groupId, groupId), eq(eventGroupAdministrators.userId, user.id)));
    if (existing) throw new Error('このユーザーはすでに管理者です');

    const [created] = await database.insert(eventGroupAdministrators)
        .values({ groupId, userId: user.id, role: parsedRole.data })
        .returning({ createdAt: eventGroupAdministrators.createdAt });
    return {
        id: user.id,
        name: user.name,
        email: user.email,
        isOwner: false,
        role: parsedRole.data,
        addedAt: created.createdAt.toISOString(),
    };
}

export async function updateAdministratorRole(
    groupId: string,
    userId: string,
    role: AdministratorRole,
): Promise<ActionResult> {
    const { ownerId } = await requireGroupManager(groupId);
    const parsedRole = z.enum(AdministratorRole).safeParse(role);
    if (!parsedRole.success) return failure('役割が正しくありません');
    if (userId === ownerId) return failure('オーナーの役割は変更できません');

    const database = await getDatabase();
    const updated = await database.update(eventGroupAdministrators)
        .set({ role: parsedRole.data })
        .where(and(eq(eventGroupAdministrators.groupId, groupId), eq(eventGroupAdministrators.userId, userId)))
        .returning({ userId: eventGroupAdministrators.userId });
    return updated.length > 0 ? success() : failure('管理者が見つかりません');
}

export async function removeAdministrator(groupId: string, userId: string): Promise<void> {
    await requireGroupManager(groupId);
    const database = await getDatabase();
    const [group] = await database.select({ ownerId: eventGroups.ownerId }).from(eventGroups).where(eq(eventGroups.id, groupId));
    if (!group) notFound();
    if (group.ownerId === userId) throw new Error('オーナーは削除できません');

    const deleted = await database.delete(eventGroupAdministrators)
        .where(and(eq(eventGroupAdministrators.groupId, groupId), eq(eventGroupAdministrators.userId, userId)))
        .returning({ userId: eventGroupAdministrators.userId });
    if (deleted.length === 0) throw new Error('管理者が見つかりません');
}

/**
 * グループの参加者から削除する。作成済みのイベントの参加者は変更しない。
 *
 * @param groupId - グループID
 * @param userId - 削除する参加者のユーザーID
 */
export async function removeParticipant(groupId: string, userId: string): Promise<ActionResult> {
    await requireGroupManager(groupId);
    const database = await getDatabase();
    const participants = await getGroupParticipants(database, groupId);
    if (!participants.some(({ id }) => id === userId)) return failure('参加者が見つかりません');

    await database.insert(eventGroupParticipantExclusions)
        .values({ groupId, userId })
        .onConflictDoUpdate({
            target: [eventGroupParticipantExclusions.groupId, eventGroupParticipantExclusions.userId],
            set: { excludedAt: sql`CURRENT_TIMESTAMP` },
        });
    refresh();
    return success();
}

export async function createEvent(groupId: string, form: EventForm): Promise<string> {
    const { ownerId } = await requireGroupManager(groupId);
    const parsedName = form.name.trim();
    if (!parsedName) throw new Error('イベント名を入力してください');

    const parseDate = (value: string): Date | null => {
        if (!value) return null;
        const date = parseDateTimeInputValue(value);
        if (!date) throw new Error('日時が正しくありません');
        return date;
    };

    const database = await getDatabase();
    return database.transaction(async (tx) => {
        const [event] = await tx.insert(events)
            .values({
                groupId,
                ownerId,
                name: parsedName,
                description: form.description.trim() || null,
                place: form.place.trim() || null,
                mapUrl: form.mapUrl.trim() || null,
                startsAt: parseDate(form.startsAt),
                endsAt: parseDate(form.endsAt),
                registrationEndsAt: parseDate(form.registrationEndsAt),
                allowVisitorListSharing: form.allowVisitorListSharing,
            })
            .returning({ id: events.id });

        await tx.insert(eventAdministrators).values({ eventId: event.id, userId: ownerId });

        const participants = await getGroupParticipants(tx, groupId);
        if (participants.length > 0) {
            await tx.insert(attendances)
                .values(participants.map(({ id, details }) => ({ eventId: event.id, userId: id, details })));
        }
        return event.id;
    });
}
