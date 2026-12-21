// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use server';

import { z } from 'zod';

import { getPrismaClient } from '@/lib/prisma';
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
    const prisma = await getPrismaClient();
    const event = await prisma.event.findUniqueOrThrow({
        where: { id: eventId },
        select: { owner: { select: { id: true, name: true, email: true } } },
    });
    const admins = await prisma.eventAdministrator.findMany({
        where: { eventId },
        select: {
            createdAt: true,
            user: { select: { id: true, name: true, email: true } },
        },
        orderBy: { createdAt: 'asc' },
    });

    return [
        { ...event.owner, role: 'owner', addedAt: null },
        ...admins.map((admin) => ({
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

    const prisma = await getPrismaClient();
    return await prisma.$transaction(async (tx) => {
        const event = await tx.event.findUniqueOrThrow({ where: { id: eventId }, select: { ownerId: true } });

        const user = await tx.user.findUnique({ where: { email: parsedEmail.data } });
        if (!user) return failure('ユーザーが見つかりません。');
        if (user.id === event.ownerId) return failure('オーナーはすでに管理者です。');

        const exists = await tx.eventAdministrator.findUnique({
            where: { eventId_userId: { eventId, userId: user.id } },
        });
        if (exists) return failure('このユーザーはすでに管理者です。');

        await tx.eventAdministrator.create({ data: { eventId, userId: user.id } });

        // 管理者を attendance に登録
        await tx.attendance.upsert({
            where: { eventId_userId: { eventId, userId: user.id } },
            create: { eventId, userId: user.id },
            update: {},
        });

        return success();
    });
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
    const prisma = await getPrismaClient();
    return await prisma.$transaction(async (tx) => {
        const event = await tx.event.findUniqueOrThrow({ where: { id: eventId }, select: { ownerId: true } });
        if (userId === event.ownerId) return failure('オーナーは削除できません。');

        const result = await tx.eventAdministrator.deleteMany({ where: { eventId, userId } });
        if (result.count === 0) return failure('管理者が見つかりません。');

        return success();
    });
}
