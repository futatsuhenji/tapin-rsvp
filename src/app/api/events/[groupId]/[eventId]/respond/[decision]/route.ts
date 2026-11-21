// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-FileCopyrightText: 2026 Yu Yokoyama <25w6105e@shinshu-u.ac.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import cuid from 'cuid';
import { NextResponse } from 'next/server';

import { AttendanceType } from '@/generated/prisma/enums';
import { getPrismaClient } from '@/lib/prisma';
import { recordAttendanceHistory } from '@/utils/attendanceHistory';
import { sendAttendanceConfirmationMail } from '@/utils/mail';

import type { NextRequest } from 'next/server';


// メール内の「出席/欠席」ボタンから開かれるため、Server ActionではなくRoute Handlerとして提供する。
export async function GET(
    request: NextRequest,
    { params }: { params: Promise<{ groupId: string; eventId: string; decision: string }> },
) {
    const { decision } = await params;
    const token = request.nextUrl.searchParams.get('token');

    if (!token) return NextResponse.json({ message: 'token is required' }, { status: 400 });
    if (decision !== 'attend' && decision !== 'absence') {
        return NextResponse.json({ message: 'invalid decision' }, { status: 400 });
    }

    const prisma = await getPrismaClient();
    const attendance = await prisma.attendance.findFirst({
        where: { secret: token },
        include: {
            event: true,
            user: { select: { email: true, name: true } },
        },
    });

    if (!attendance) return NextResponse.json({ message: 'Token not found' }, { status: 404 });

    // トークンの再生成
    const newSecret = cuid();
    const newAttendance = decision === 'attend' ? AttendanceType.PRESENCE : AttendanceType.ABSENCE;

    await prisma.$transaction(async (tx) => {
        await tx.attendance.update({
            where: { eventId_userId: { eventId: attendance.eventId, userId: attendance.userId } },
            data: {
                attendance: newAttendance,
                isMailOpened: true,
                secret: newSecret,
            },
        });
        await recordAttendanceHistory(tx, {
            eventId: attendance.eventId,
            userId: attendance.userId,
            attendance: newAttendance,
            comment: attendance.comment,
            source: 'mail',
        });
    });

    // 新しいトークンで完了メールを送信
    await sendAttendanceConfirmationMail({
        to: attendance.user.email,
        userName: attendance.user.name,
        eventName: attendance.event.name,
        attendance: newAttendance,
        groupId: attendance.event.groupId,
        eventId: attendance.eventId,
        token: newSecret,
    });

    const origin = process.env.NEXT_PUBLIC_APP_URL!;
    const redirectUrl = `${origin}/event/${attendance.event.groupId}/${attendance.eventId}/response?decision=${decision}`;
    return NextResponse.redirect(redirectUrl, 302);
}
