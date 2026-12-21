// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import { notFound, redirect } from 'next/navigation';
import { z } from 'zod';

import EventParticipantPage from './client';
import type { AttendancePayload, AttendanceStatus, EventPayload, ManageInfo } from './client';
import { AttendanceType } from '@/generated/prisma/enums';
import { getPrismaClient } from '@/lib/prisma';
import { buildEventPageLink } from '@/utils/attendance';
import { recordAttendanceHistory } from '@/utils/attendanceHistory';
import { getAttendanceTokenFromCookieStore, getJwtFromCookieStore } from '@/utils/auth';
import { sendAttendanceConfirmationMail } from '@/utils/mail';

/**
 * リクエストを行ったユーザーを特定する。
 *
 * ログインセッションがなければ、メール内の認証URLから発行された出欠登録用トークンを用いる。
 * 出欠登録用トークンはイベント情報の表示と出欠登録にのみ使用できる。
 *
 * @param eventId - アクセス対象のイベントID
 * @returns ユーザーIDと、出欠登録用トークンによる認証かどうか（未認証の場合は null）
 */
async function resolveRequester(eventId: string): Promise<{ userId: string; scoped: boolean } | null> {
    const jwt = await getJwtFromCookieStore();
    if (jwt) return { userId: jwt.user.id, scoped: false };
    const attendanceToken = await getAttendanceTokenFromCookieStore(eventId);
    if (attendanceToken) return { userId: attendanceToken.user.id, scoped: true };
    return null;
}

async function saveAttendance(
    groupId: string,
    eventId: string,
    status: AttendanceStatus,
    comment: string,
): Promise<AttendancePayload | null> {
    'use server';
    const requester = await resolveRequester(eventId);
    if (!requester) redirect('/login');
    const parsed = z.object({
        status: z.enum(AttendanceType),
        comment: z.string().max(1000),
    }).safeParse({ status, comment });
    if (!parsed.success) return null;

    const prisma = await getPrismaClient();
    const where = { eventId_userId: { eventId, userId: requester.userId } };
    const current = await prisma.attendance.findUnique({
        where,
        select: { event: { select: { groupId: true, name: true, registrationEndsAt: true } } },
    });
    if (!current || current.event.groupId !== groupId) return null;
    // 回答期限後は回答を受け付けない
    if (current.event.registrationEndsAt && current.event.registrationEndsAt < new Date()) return null;

    const updated = await prisma.$transaction(async (tx) => {
        const result = await tx.attendance.update({
            where,
            data: { attendance: parsed.data.status, comment: parsed.data.comment },
            select: {
                attendance: true,
                comment: true,
                updatedAt: true,
                secret: true,
                user: { select: { email: true, name: true } },
            },
        });
        await recordAttendanceHistory(tx, {
            eventId,
            userId: requester.userId,
            attendance: result.attendance,
            comment: result.comment,
            source: 'web',
        });
        return result;
    });

    // メールのリンクから回答した参加者には、従来どおり回答控えを送る
    let confirmationMailSent = false;
    if (requester.scoped) {
        try {
            await sendAttendanceConfirmationMail({
                to: updated.user.email,
                userName: updated.user.name,
                eventName: current.event.name,
                attendance: updated.attendance ?? AttendanceType.UNANSWERED,
                groupId,
                eventId,
                token: updated.secret,
            });
            confirmationMailSent = true;
        } catch (e) {
            console.error('Failed to send attendance confirmation mail', e);
        }
    }
    return {
        status: updated.attendance ?? AttendanceType.UNANSWERED,
        comment: updated.comment,
        updatedAt: updated.updatedAt.toISOString(),
        confirmationMailSent,
    };
}

export default async function EventParticipantRoute({
    params,
    searchParams,
}: {
    params: Promise<{ groupId: string; eventId: string }>;
    searchParams: Promise<{ token?: string }>;
}) {
    const { groupId, eventId } = await params;
    // 旧形式のメール内リンク（トークンを直接含むURL）は、認証URLを経由して出欠登録用トークンを発行し、
    // トークンを含まないURLで開き直す
    const { token: legacyToken } = await searchParams;
    if (legacyToken) {
        redirect(buildEventPageLink({
            origin: process.env.NEXT_PUBLIC_APP_URL!,
            groupId,
            eventId,
            token: legacyToken,
        }));
    }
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

    const requester = await resolveRequester(eventId);
    let initialAttendance: AttendancePayload | null = null;
    let isManager = false;
    if (requester) {
        const attendance = await prisma.attendance.findUnique({
            where: { eventId_userId: { eventId, userId: requester.userId } },
            select: { attendance: true, comment: true, updatedAt: true },
        });
        if (attendance) {
            initialAttendance = {
                status: attendance.attendance ?? AttendanceType.UNANSWERED,
                comment: attendance.comment,
                updatedAt: attendance.updatedAt.toISOString(),
            };
        }
        // 出欠登録用トークンでは管理機能を利用できないため、ログインセッションの場合のみ判定する
        if (!requester.scoped && event.ownerId === requester.userId) {
            isManager = true;
        } else if (!requester.scoped) {
            const administrator = await prisma.eventAdministrator.findUnique({
                where: { eventId_userId: { eventId, userId: requester.userId } },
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
            showReceptionCode={requester !== null && !requester.scoped}
        />
    );
}
