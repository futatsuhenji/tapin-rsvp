// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import { and, asc, eq } from 'drizzle-orm';
import { forbidden, notFound } from 'next/navigation';
import { z } from 'zod';

import GroupManagePage from './client';
import type { Administrator, EventForm, GroupDetail, GroupManageActions } from './client';
import { attendances, eventAdministrators, eventGroupAdministrators, eventGroups, events, users } from '@/db/schema';
import { getDatabase } from '@/lib/database';
import { getJwtFromCookieStore } from '@/utils/auth';

async function requireGroupManager(groupId: string): Promise<{ userId: string; ownerId: string }> {
    const jwt = await getJwtFromCookieStore();
    if (!jwt) forbidden();

    const database = await getDatabase();
    const group = await database.query.eventGroups.findFirst({
        where: eq(eventGroups.id, groupId),
        columns: { ownerId: true },
        with: {
            administrators: {
                where: eq(eventGroupAdministrators.userId, jwt.user.id),
                columns: { userId: true },
            },
        },
    });
    if (!group) notFound();
    if (group.ownerId !== jwt.user.id && group.administrators.length === 0) forbidden();
    return { userId: jwt.user.id, ownerId: group.ownerId };
}

async function updateGroup(groupId: string, name: string, description: string): Promise<GroupDetail> {
    'use server';
    await requireGroupManager(groupId);
    const trimmedName = name.trim();
    if (!trimmedName) throw new Error('グループ名を入力してください');

    const database = await getDatabase();
    await database.update(eventGroups)
        .set({ name: trimmedName, description: description.trim() || null })
        .where(eq(eventGroups.id, groupId));
    const [group] = await database
        .select({
            id: eventGroups.id,
            name: eventGroups.name,
            description: eventGroups.description,
            ownerId: eventGroups.ownerId,
            ownerName: users.name,
            ownerEmail: users.email,
        })
        .from(eventGroups)
        .innerJoin(users, eq(users.id, eventGroups.ownerId))
        .where(eq(eventGroups.id, groupId));
    if (!group) notFound();
    return group;
}

async function addAdministrator(groupId: string, email: string): Promise<Administrator> {
    'use server';
    await requireGroupManager(groupId);
    const parsedEmail = z.email().safeParse(email.trim());
    if (!parsedEmail.success) throw new Error('メールアドレスが正しくありません');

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
        .values({ groupId, userId: user.id })
        .returning({ createdAt: eventGroupAdministrators.createdAt });
    return {
        id: user.id,
        name: user.name,
        email: user.email,
        role: 'admin',
        addedAt: created.createdAt.toISOString(),
    };
}

async function removeAdministrator(groupId: string, userId: string): Promise<void> {
    'use server';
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

async function createEvent(groupId: string, form: EventForm): Promise<string> {
    'use server';
    const { ownerId } = await requireGroupManager(groupId);
    const parsedName = form.name.trim();
    if (!parsedName) throw new Error('イベント名を入力してください');

    const parseDate = (value: string): Date | null => {
        if (!value) return null;
        const date = new Date(value);
        if (Number.isNaN(date.getTime())) throw new Error('日時が正しくありません');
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

        const groupAdmins = await tx
            .select({ userId: eventGroupAdministrators.userId })
            .from(eventGroupAdministrators)
            .where(eq(eventGroupAdministrators.groupId, groupId));
        await tx.insert(attendances)
            .values([ownerId, ...groupAdmins.map((admin) => admin.userId)].map((userId) => ({ eventId: event.id, userId })))
            .onConflictDoNothing();
        return event.id;
    });
}

export default async function GroupManageRoute({ params }: { params: Promise<{ groupId: string }> }) {
    const { groupId } = await params;
    await requireGroupManager(groupId);
    const database = await getDatabase();
    const group = await database.query.eventGroups.findFirst({
        where: eq(eventGroups.id, groupId),
        columns: { id: true, name: true, description: true, ownerId: true },
        with: { owner: { columns: { id: true, name: true, email: true } } },
    });
    if (!group) notFound();

    const administrators = await database.query.eventGroupAdministrators.findMany({
        where: eq(eventGroupAdministrators.groupId, groupId),
        orderBy: [asc(eventGroupAdministrators.createdAt)],
        columns: { createdAt: true },
        with: { user: { columns: { id: true, name: true, email: true } } },
    });
    const initialGroup: GroupDetail = {
        ...group,
        ownerName: group.owner.name,
        ownerEmail: group.owner.email,
    };
    const initialAdministrators: Administrator[] = [
        { id: group.owner.id, name: group.owner.name, email: group.owner.email, role: 'owner', addedAt: null },
        ...administrators.map((admin) => ({
            id: admin.user.id,
            name: admin.user.name,
            email: admin.user.email,
            role: 'admin' as const,
            addedAt: admin.createdAt.toISOString(),
        })),
    ];
    const actions: GroupManageActions = { updateGroup, addAdministrator, removeAdministrator, createEvent };

    return <GroupManagePage groupId={groupId} initialGroup={initialGroup} initialAdministrators={initialAdministrators} actions={actions} />;
}
