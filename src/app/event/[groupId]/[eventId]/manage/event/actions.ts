// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use server';

import { z } from 'zod';

import { getPrismaClient } from '@/lib/prisma';
import { failure, requireEventManager, success } from '@/utils/action';
import { isInvitationSent } from '@/utils/invitation';

import type { ActionResult } from '@/utils/action';


export type EditableEvent = {
    name: string;
    description: string | null;
    place: string | null;
    mapUrl: string | null;
    allowVisitorListSharing: boolean;
    registrationEndsAt: string | null;
    startsAt: string | null;
    endsAt: string | null;
};

export type EventUpdate = {
    name?: string;
    description?: string;
    place?: string;
    mapUrl?: string;
    allowVisitorListSharing?: boolean;
    registrationEndsAt?: string;
    startsAt?: string;
    endsAt?: string;
};

const eventUpdateSchema = z.object({
    name: z.string().min(1).optional(),
    description: z.string().optional(),
    place: z.string().optional(),
    mapUrl: z.url().optional().or(z.literal('')),
    allowVisitorListSharing: z.boolean().optional(),
    registrationEndsAt: z.iso.datetime().optional(),
    startsAt: z.iso.datetime().optional(),
    endsAt: z.iso.datetime().optional(),
});


/**
 * 編集用のイベント情報を取得する。
 *
 * @param groupId - グループID
 * @param eventId - イベントID
 * @returns イベント情報と招待メールの送信状況
 */
export async function getEditableEvent(
    groupId: string,
    eventId: string,
): Promise<{ event: EditableEvent; invitationSent: boolean }> {
    await requireEventManager(groupId, eventId);
    const prisma = await getPrismaClient();
    const event = await prisma.event.findUniqueOrThrow({
        where: { id: eventId },
        select: {
            name: true,
            description: true,
            place: true,
            mapUrl: true,
            allowVisitorListSharing: true,
            registrationEndsAt: true,
            startsAt: true,
            endsAt: true,
            eventMail: { select: { eventId: true } },
        },
    });

    return {
        event: {
            name: event.name,
            description: event.description,
            place: event.place,
            mapUrl: event.mapUrl,
            allowVisitorListSharing: event.allowVisitorListSharing,
            registrationEndsAt: event.registrationEndsAt?.toISOString() ?? null,
            startsAt: event.startsAt?.toISOString() ?? null,
            endsAt: event.endsAt?.toISOString() ?? null,
        },
        invitationSent: Boolean(event.eventMail) && await isInvitationSent(prisma, eventId),
    };
}


/**
 * イベント情報を更新する。
 *
 * @param groupId - グループID
 * @param eventId - イベントID
 * @param update - 更新内容
 */
export async function updateEvent(groupId: string, eventId: string, update: EventUpdate): Promise<ActionResult> {
    await requireEventManager(groupId, eventId);
    const parsed = eventUpdateSchema.safeParse(update);
    if (!parsed.success) return failure('入力内容が正しくありません');

    const { registrationEndsAt, startsAt, endsAt, ...rest } = parsed.data;
    const prisma = await getPrismaClient();
    // 参加者一覧の共有の有無は招待メールに明記するため、招待メールの送信後は変更できない
    if (parsed.data.allowVisitorListSharing !== undefined) {
        const current = await prisma.event.findUniqueOrThrow({
            where: { id: eventId },
            select: { allowVisitorListSharing: true },
        });
        if (
            parsed.data.allowVisitorListSharing !== current.allowVisitorListSharing
            && (await prisma.attendance.count({ where: { eventId, attendance: { not: null } } })) > 0
        ) {
            return failure('招待メールの送信後は参加者一覧の共有設定を変更できません');
        }
    }
    await prisma.event.update({
        where: { id: eventId },
        data: {
            ...rest,
            registrationEndsAt: registrationEndsAt ? new Date(registrationEndsAt) : undefined,
            startsAt: startsAt ? new Date(startsAt) : undefined,
            endsAt: endsAt ? new Date(endsAt) : undefined,
        },
    });
    return success();
}
