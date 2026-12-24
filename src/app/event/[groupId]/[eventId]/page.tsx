// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import { and, eq } from 'drizzle-orm';
import { notFound, redirect } from 'next/navigation';
import { z } from 'zod';

import EventTimetable from './_components/eventTimetable';
import ScheduleSection from './_components/scheduleSection';
import SurveySection from './_components/surveySection';
import EventParticipantPage from './client';
import type { AttendancePayload, AttendanceStatus, EventPayload, ManageInfo } from './client';
import { AttendanceType } from '@/db/enums';
import { attendances, eventAdministrators, events, users } from '@/db/schema';
import { getDatabase } from '@/lib/database';
import { buildEventPageLink } from '@/utils/attendance';
import { recordAttendanceHistory } from '@/utils/attendanceHistory';
import { getAppleWalletConfig } from '@/utils/appleWallet';
import { getAttendanceTokenFromCookieStore, getJwtFromCookieStore } from '@/utils/auth';
import { getGoogleWalletConfig } from '@/utils/googleWallet';
import { buildLoginPath } from '@/utils/loginPath';
import { sendAttendanceConfirmationMail } from '@/utils/mail';
import { findSchedule, getScheduleStatus } from '@/utils/schedule';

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
    if (!requester) redirect(buildLoginPath(`/event/${groupId}/${eventId}`));
    const parsed = z.object({
        status: z.enum(AttendanceType),
        comment: z.string().max(1000),
    }).safeParse({ status, comment });
    if (!parsed.success) return null;

    const database = await getDatabase();
    const where = and(eq(attendances.eventId, eventId), eq(attendances.userId, requester.userId));
    const [current] = await database
        .select({
            event: { groupId: events.groupId, name: events.name, registrationEndsAt: events.registrationEndsAt },
            user: { email: users.email, name: users.name },
        })
        .from(attendances)
        .innerJoin(events, eq(events.id, attendances.eventId))
        .innerJoin(users, eq(users.id, attendances.userId))
        .where(where);
    if (!current || current.event.groupId !== groupId) return null;
    // 回答期限後は回答を受け付けない
    if (current.event.registrationEndsAt && current.event.registrationEndsAt < new Date()) return null;

    const updated = await database.transaction(async (tx) => {
        const [result] = await tx.update(attendances)
            .set({ attendance: parsed.data.status, comment: parsed.data.comment })
            .where(where)
            .returning({
                attendance: attendances.attendance,
                comment: attendances.comment,
                updatedAt: attendances.updatedAt,
                secret: attendances.secret,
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
                to: current.user.email,
                userName: current.user.name,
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
    const database = await getDatabase();
    const event = await database.query.events.findFirst({
        where: eq(events.id, eventId),
        columns: {
            id: true,
            groupId: true,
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
        with: { group: { columns: { name: true } } },
    });
    if (!event || event.groupId !== groupId) notFound();

    const requester = await resolveRequester(eventId);
    let initialAttendance: AttendancePayload | null = null;
    let isInvited = false;
    let isManager = false;
    if (requester) {
        const [attendance] = await database
            .select({
                attendance: attendances.attendance,
                comment: attendances.comment,
                updatedAt: attendances.updatedAt,
            })
            .from(attendances)
            .where(and(eq(attendances.eventId, eventId), eq(attendances.userId, requester.userId)));
        if (attendance) {
            isInvited = attendance.attendance !== null;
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
            const [administrator] = await database
                .select({ userId: eventAdministrators.userId })
                .from(eventAdministrators)
                .where(and(eq(eventAdministrators.eventId, eventId), eq(eventAdministrators.userId, requester.userId)));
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

    // 公開済みで、日程が確定していない日程調整
    const scheduleSurvey = initialAttendance && await findSchedule(database, eventId);
    const scheduleStatus = scheduleSurvey && getScheduleStatus(scheduleSurvey);
    const isScheduling = scheduleStatus === 'open' || scheduleStatus === 'closed';
    // 日時が未定の間は、招待メールが届いていない参加者に出欠を尋ねない
    const isAttendancePending = isScheduling && !event.startsAt && !isInvited;

    const wallets = {
        google: await getGoogleWalletConfig() !== null,
        apple: await getAppleWalletConfig() !== null,
    };

    return (
        <EventParticipantPage
            groupId={groupId}
            eventId={eventId}
            initialEvent={initialEvent}
            initialAttendance={initialAttendance}
            initialManageInfo={initialManageInfo}
            onAttendanceSave={saveAttendance}
            showReceptionCode={requester !== null && !requester.scoped}
            timetable={<EventTimetable eventId={eventId} period={initialEvent} />}
            isAttendancePending={isAttendancePending}
            scheduleSection={requester && scheduleSurvey && isScheduling && (
                <ScheduleSection
                    groupId={groupId}
                    eventId={eventId}
                    userId={requester.userId}
                    scheduleSurvey={scheduleSurvey}
                    beforeAttendance={isAttendancePending}
                />
            )}
            surveySection={requester && initialAttendance && (
                <SurveySection groupId={groupId} eventId={eventId} userId={requester.userId} />
            )}
            wallets={wallets}
        />
    );
}
