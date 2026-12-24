// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import { eq } from 'drizzle-orm';
import { NextResponse } from 'next/server';

import { recordAttendanceHistory } from '@/utils/attendanceHistory';
import { AttendanceType } from '@/db/enums';
import { attendances, events, receptions, users } from '@/db/schema';
import { getDatabase } from '@/lib/database';
import { logger } from '@/lib/logger';
import { getJwtFromCookieStore } from '@/utils/auth';
import { consumeRegistrationToken } from '@/utils/registration';

import type { NextRequest } from 'next/server';
import type { RegisterPayload } from '@/utils/registration';


function redirectToResult(groupId: string, eventId: string, status: string): NextResponse {
    const location = `/event/${groupId}/${eventId}/register?status=${encodeURIComponent(status)}`;
    return new NextResponse(null, { status: 302, headers: { Location: location } });
}


// メール認証後のリダイレクト先として開かれるため、Server ActionではなくRoute Handlerとして提供する。
export async function GET(
    request: NextRequest,
    { params }: { params: Promise<{ groupId: string; eventId: string }> },
) {
    const { groupId, eventId } = await params;
    const token = request.nextUrl.searchParams.get('token');
    if (!token) return NextResponse.json({ message: 'Invalid parameters' }, { status: 400 });

    const jwt = await getJwtFromCookieStore();
    if (!jwt?.user?.email) return redirectToResult(groupId, eventId, 'unauthorized');

    let payload: RegisterPayload;
    try {
        payload = await consumeRegistrationToken(token);
    } catch (e) {
        logger.error({ err: e }, 'Failed to consume registration token');
        return redirectToResult(groupId, eventId, 'token-invalid');
    }

    if (payload.groupId !== groupId || payload.eventId !== eventId) {
        return redirectToResult(groupId, eventId, 'token-mismatch');
    }

    if (payload.email.toLowerCase() !== jwt.user.email.toLowerCase()) {
        return redirectToResult(groupId, eventId, 'email-mismatch');
    }

    const database = await getDatabase();
    const [event] = await database.select({ groupId: events.groupId }).from(events).where(eq(events.id, eventId));
    if (!event || event.groupId !== groupId) {
        return redirectToResult(groupId, eventId, 'event-not-found');
    }

    try {
        await database.transaction(async (tx) => {
            const [user] = await tx.insert(users)
                .values({ email: payload.email, name: payload.name })
                .onConflictDoUpdate({ target: users.email, set: { name: payload.name } })
                .returning({ id: users.id });

            const [attendance] = await tx.insert(attendances)
                .values({ eventId, userId: user.id, attendance: AttendanceType.PRESENCE })
                .onConflictDoUpdate({
                    target: [attendances.eventId, attendances.userId],
                    set: { attendance: AttendanceType.PRESENCE },
                })
                .returning({ comment: attendances.comment });
            await recordAttendanceHistory(tx, {
                eventId,
                userId: user.id,
                attendance: AttendanceType.PRESENCE,
                comment: attendance.comment,
                source: 'register',
            });

            await tx.insert(receptions)
                .values({ eventId, visitorId: user.id, isRecepted: true })
                .onConflictDoUpdate({
                    target: [receptions.eventId, receptions.visitorId],
                    set: { isRecepted: true },
                });
        });
    } catch (e) {
        logger.error({ err: e }, 'Failed to complete event registration');
        return redirectToResult(groupId, eventId, 'failed');
    }

    return redirectToResult(groupId, eventId, 'completed');
}
