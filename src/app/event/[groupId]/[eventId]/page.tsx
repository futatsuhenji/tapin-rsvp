// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import { notFound } from 'next/navigation';
import { z } from 'zod';

import EventParticipantPage from './client';
import type { AttendancePayload, AttendanceStatus, EventPayload, ManageInfo } from './client';
import { AttendanceType } from '@/generated/prisma/enums';
import { getPrismaClient } from '@/lib/prisma';
import { requireEventAccess } from '@/utils/action';
import { recordAttendanceHistory } from '@/utils/attendanceHistory';
import { getJwtFromCookieStore } from '@/utils/auth';

async function saveAttendance(
    groupId: string,
    eventId: string,
    status: AttendanceStatus,
    comment: string,
): Promise<AttendancePayload | null> {
    'use server';
    const user = await requireEventAccess(groupId, eventId);
    const parsed = z.object({
        status: z.enum(AttendanceType),
        comment: z.string().max(1000),
    }).safeParse({ status, comment });
    if (!parsed.success) return null;

    const prisma = await getPrismaClient();
    const where = { eventId_userId: { eventId, userId: user.id } };
    if (!(await prisma.attendance.findUnique({ where, select: { userId: true } }))) return null;

    const updated = await prisma.$transaction(async (tx) => {
        const result = await tx.attendance.update({
            where,
            data: { attendance: parsed.data.status, comment: parsed.data.comment },
            select: { attendance: true, comment: true, updatedAt: true },
        });
        await recordAttendanceHistory(tx, {
            eventId,
            userId: user.id,
            attendance: result.attendance,
            comment: result.comment,
            source: 'web',
        });
        return result;
    });
    return {
        status: updated.attendance ?? AttendanceType.UNANSWERED,
        comment: updated.comment,
        updatedAt: updated.updatedAt.toISOString(),
    };
}

export default async function EventParticipantRoute({
    params,
}: {
    params: Promise<{ groupId: string; eventId: string }>;
}) {
    const { groupId, eventId } = await params;
    const prisma = await getPrismaClient();
    const event = await prisma.event.findUnique({
        where: { id: eventId },
        select: {
            id: true,
            groupId: true,
            group: { select: { name: true } },
            ownerId: true,
            name: true,
            description: true,
            place: true,
            mapUrl: true,
            allowVisitorListSharing: true,
            registrationEndsAt: true,
            startsAt: true,
            endsAt: true,
        },
    });
    if (!event || event.groupId !== groupId) notFound();

    const jwt = await getJwtFromCookieStore();
    let initialAttendance: AttendancePayload | null = null;
    let isManager = false;
    if (jwt) {
        const attendance = await prisma.attendance.findUnique({
            where: { eventId_userId: { eventId, userId: jwt.user.id } },
            select: { attendance: true, comment: true, updatedAt: true },
        });
        if (attendance) {
            initialAttendance = {
                status: attendance.attendance ?? AttendanceType.UNANSWERED,
                comment: attendance.comment,
                updatedAt: attendance.updatedAt.toISOString(),
            };
        }
        if (event.ownerId === jwt.user.id) {
            isManager = true;
        } else {
            const administrator = await prisma.eventAdministrator.findUnique({
                where: { eventId_userId: { eventId, userId: jwt.user.id } },
                select: { userId: true },
            });
            isManager = Boolean(administrator);
        }
    }

    const initialEvent: EventPayload = {
        id: event.id,
        name: event.name,
        groupName: event.group.name,
        description: event.description,
        place: event.place,
        mapUrl: event.mapUrl,
        allowVisitorListSharing: event.allowVisitorListSharing,
        registrationEndsAt: event.registrationEndsAt?.toISOString() ?? null,
        startsAt: event.startsAt?.toISOString() ?? null,
        endsAt: event.endsAt?.toISOString() ?? null,
    };
    const initialManageInfo: ManageInfo = { isManager };

    return (
        <EventParticipantPage
            groupId={groupId}
            eventId={eventId}
            initialEvent={initialEvent}
            initialAttendance={initialAttendance}
            initialManageInfo={initialManageInfo}
            onAttendanceSave={saveAttendance}
        />
    );
}
