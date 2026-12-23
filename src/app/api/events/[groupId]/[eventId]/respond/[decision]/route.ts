// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-FileCopyrightText: 2026 Yu Yokoyama <25w6105e@shinshu-u.ac.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import { NextResponse } from 'next/server';

import { and, eq } from 'drizzle-orm';

import { AttendanceType } from '@/db/enums';
import { attendances } from '@/db/schema';
import { getDatabase } from '@/lib/database';
import { recordAttendanceHistory } from '@/utils/attendanceHistory';
import { buildAttendanceAuthUrl, buildAttendanceRespondPath } from '@/utils/attendance';
import { getAttendanceTokenFromCookieStore, getJwtFromCookieStore } from '@/utils/auth';
import { getReplyAddress } from '@/utils/inboundMail';
import { sendAttendanceConfirmationMail } from '@/utils/mail';

import type { NextRequest } from 'next/server';


function redirectTo(path: string): NextResponse {
    return NextResponse.redirect(new URL(path, process.env.NEXT_PUBLIC_APP_URL!), 302);
}


// メール内の「出席/欠席」ボタンから開かれるため、Server ActionではなくRoute Handlerとして提供する。
// ボタンのリンク先は認証URL（/api/auth/attendance）で、そこで発行された出欠登録用トークンで本人を確認する。
export async function GET(
    request: NextRequest,
    { params }: { params: Promise<{ groupId: string; eventId: string; decision: string }> },
) {
    const { groupId, eventId, decision } = await params;

    if (decision !== 'attend' && decision !== 'absence') {
        return NextResponse.json({ message: 'invalid decision' }, { status: 400 });
    }

    // 旧形式のリンク（トークンを直接含むURL）で送信済みのメールにも対応するため、認証URLを経由させる
    const legacyToken = request.nextUrl.searchParams.get('token');
    if (legacyToken) {
        return NextResponse.redirect(buildAttendanceAuthUrl({
            origin: process.env.NEXT_PUBLIC_APP_URL!,
            token: legacyToken,
            redirectPath: buildAttendanceRespondPath({ groupId, eventId, action: decision }),
        }), 302);
    }

    const eventPage = `/event/${groupId}/${eventId}`;

    // メールのリンクから明示的に指定された参加者を優先し、なければログイン中のユーザーとする
    const attendanceToken = await getAttendanceTokenFromCookieStore(eventId);
    const session = attendanceToken ? null : await getJwtFromCookieStore();
    const userId = attendanceToken?.user.id ?? session?.user.id;
    if (!userId) return redirectTo(eventPage);

    const database = await getDatabase();
    const attendance = await database.query.attendances.findFirst({
        where: and(eq(attendances.eventId, eventId), eq(attendances.userId, userId)),
        with: {
            event: true,
            user: { columns: { email: true, name: true } },
        },
    });
    if (!attendance || attendance.event.groupId !== groupId) {
        return NextResponse.json({ message: 'Attendance not found' }, { status: 404 });
    }

    if (attendance.event.registrationEndsAt && attendance.event.registrationEndsAt < new Date()) {
        return redirectTo(`${eventPage}/response?decision=closed`);
    }

    const newAttendance = decision === 'attend' ? AttendanceType.PRESENCE : AttendanceType.ABSENCE;
    // リンクは繰り返し使用できるため、トークン（secret）は再生成しない
    await database.transaction(async (tx) => {
        await tx.update(attendances)
            .set({ attendance: newAttendance, isMailOpened: true })
            .where(and(eq(attendances.eventId, eventId), eq(attendances.userId, userId)));
        await recordAttendanceHistory(tx, {
            eventId,
            userId,
            attendance: newAttendance,
            comment: attendance.comment,
            source: 'mail',
        });
    });

    try {
        await sendAttendanceConfirmationMail({
            to: attendance.user.email,
            replyTo: await getReplyAddress(database, eventId, userId),
            userName: attendance.user.name,
            eventName: attendance.event.name,
            attendance: newAttendance,
            groupId,
            eventId,
            token: attendance.secret,
        });
    } catch (e) {
        // 回答自体は保存済みのため、確認メールの送信に失敗しても回答完了ページを表示する
        console.error('Failed to send attendance confirmation mail', e);
    }

    return redirectTo(`${eventPage}/response?decision=${decision}`);
}
