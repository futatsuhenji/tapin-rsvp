// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import { forbidden, notFound } from 'next/navigation';
import { z } from 'zod';

import GroupManagePage from './client';
import type { Administrator, EventForm, GroupDetail, GroupManageActions } from './client';
import { getPrismaClient } from '@/lib/prisma';
import { getJwtFromCookieStore } from '@/utils/auth';

async function requireGroupManager(groupId: string): Promise<{ userId: string; ownerId: string }> {
    const jwt = await getJwtFromCookieStore();
    if (!jwt) forbidden();

    const prisma = await getPrismaClient();
    const group = await prisma.eventGroup.findUnique({
        where: { id: groupId },
        select: {
            ownerId: true,
            administrators: { where: { userId: jwt.user.id }, select: { userId: true } },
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

    const prisma = await getPrismaClient();
    const group = await prisma.eventGroup.update({
        where: { id: groupId },
        select: {
            id: true,
            name: true,
            description: true,
            ownerId: true,
            owner: { select: { name: true, email: true } },
        },
        data: { name: trimmedName, description: description.trim() || null },
    });
    return { ...group, ownerName: group.owner.name, ownerEmail: group.owner.email };
}

async function addAdministrator(groupId: string, email: string): Promise<Administrator> {
    'use server';
    await requireGroupManager(groupId);
    const parsedEmail = z.email().safeParse(email.trim());
    if (!parsedEmail.success) throw new Error('メールアドレスが正しくありません');

    const prisma = await getPrismaClient();
    const group = await prisma.eventGroup.findUnique({ where: { id: groupId }, select: { ownerId: true } });
    if (!group) notFound();
    const user = await prisma.user.findUnique({ where: { email: parsedEmail.data } });
    if (!user) throw new Error('ユーザーが見つかりません');
    if (user.id === group.ownerId) throw new Error('オーナーはすでに管理者です');

    const existing = await prisma.eventGroupAdministrator.findUnique({
        where: { groupId_userId: { groupId, userId: user.id } },
    });
    if (existing) throw new Error('このユーザーはすでに管理者です');

    const created = await prisma.eventGroupAdministrator.create({
        data: { groupId, userId: user.id },
        select: { createdAt: true, user: { select: { id: true, name: true, email: true } } },
    });
    return {
        id: created.user.id,
        name: created.user.name,
        email: created.user.email,
        role: 'admin',
        addedAt: created.createdAt.toISOString(),
    };
}

async function removeAdministrator(groupId: string, userId: string): Promise<void> {
    'use server';
    await requireGroupManager(groupId);
    const prisma = await getPrismaClient();
    const group = await prisma.eventGroup.findUnique({ where: { id: groupId }, select: { ownerId: true } });
    if (!group) notFound();
    if (group.ownerId === userId) throw new Error('オーナーは削除できません');

    const result = await prisma.eventGroupAdministrator.deleteMany({
        where: { groupId, userId },
    });
    if (result.count === 0) throw new Error('管理者が見つかりません');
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

    const prisma = await getPrismaClient();
    return prisma.$transaction(async (tx) => {
        const event = await tx.event.create({
            data: {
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
            },
            select: { id: true },
        });

        await tx.eventAdministrator.create({ data: { eventId: event.id, userId: ownerId } });
        await tx.attendance.upsert({
            where: { eventId_userId: { eventId: event.id, userId: ownerId } },
            create: { eventId: event.id, userId: ownerId },
            update: {},
        });

        const groupAdmins = await tx.eventGroupAdministrator.findMany({
            where: { groupId },
            select: { userId: true },
        });
        for (const admin of groupAdmins) {
            await tx.attendance.upsert({
                where: { eventId_userId: { eventId: event.id, userId: admin.userId } },
                create: { eventId: event.id, userId: admin.userId },
                update: {},
            });
        }
        return event.id;
    });
}

export default async function GroupManageRoute({ params }: { params: Promise<{ groupId: string }> }) {
    const { groupId } = await params;
    await requireGroupManager(groupId);
    const prisma = await getPrismaClient();
    const group = await prisma.eventGroup.findUnique({
        where: { id: groupId },
        select: {
            id: true,
            name: true,
            description: true,
            ownerId: true,
            owner: { select: { id: true, name: true, email: true } },
        },
    });
    if (!group) notFound();

    const administrators = await prisma.eventGroupAdministrator.findMany({
        where: { groupId },
        orderBy: { createdAt: 'asc' },
        select: { createdAt: true, user: { select: { id: true, name: true, email: true } } },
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
