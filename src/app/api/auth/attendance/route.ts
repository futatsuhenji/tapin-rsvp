// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import { eq } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { z } from 'zod';

import { attendances, events, users } from '@/db/schema';
import { getDatabase } from '@/lib/database';
import { buildAttendanceRespondPath, buildSchedulePath, buildSurveyPath } from '@/utils/attendance';
import { ATTENDANCE_TOKEN_COOKIE, ATTENDANCE_TOKEN_TTL_SECONDS, issueAttendanceToken } from '@/utils/auth';

import type { NextRequest } from 'next/server';


/**
 * 認証後のリダイレクト先を決定する。
 *
 * オープンリダイレクトを防ぐため、トークンの対象イベントに関するページ（出欠の登録・イベントページ・日程調整・アンケート）のみを許可し、
 * それ以外はイベントページとする。
 *
 * @param redirectUrl - 指定されたリダイレクト先
 * @param groupId - 対象イベントのグループID
 * @param eventId - 対象イベントのID
 * @returns リダイレクト先のパス
 */
function resolveRedirectPath(redirectUrl: string | undefined, groupId: string, eventId: string): string {
    const eventPage = `/event/${encodeURIComponent(groupId)}/${encodeURIComponent(eventId)}`;
    const allowed = [
        eventPage,
        buildSchedulePath({ groupId, eventId }),
        buildAttendanceRespondPath({ groupId, eventId, action: 'attend' }),
        buildAttendanceRespondPath({ groupId, eventId, action: 'absence' }),
    ];
    if (redirectUrl && allowed.includes(redirectUrl)) return redirectUrl;

    const surveyId = redirectUrl?.split('/').at(-1) ?? '';
    const surveyPath = buildSurveyPath({ groupId, eventId, surveyId });
    return /^[a-z0-9]+$/.test(surveyId) && redirectUrl === surveyPath ? surveyPath : eventPage;
}


// メール内のリンクから開かれるため、Server ActionではなくRoute Handlerとして提供する。
export async function GET(request: NextRequest) {
    const parsed = z.object({ token: z.string().min(1), redirectUrl: z.string().optional() })
        .safeParse(Object.fromEntries(request.nextUrl.searchParams));
    if (!parsed.success) return NextResponse.json({ message: 'Invalid parameters' }, { status: 400 });
    const { token, redirectUrl } = parsed.data;

    const database = await getDatabase();
    const [attendance] = await database
        .select({
            eventId: attendances.eventId,
            groupId: events.groupId,
            user: { id: users.id, email: users.email },
        })
        .from(attendances)
        .innerJoin(events, eq(events.id, attendances.eventId))
        .innerJoin(users, eq(users.id, attendances.userId))
        .where(eq(attendances.secret, token));
    if (!attendance) return NextResponse.json({ message: 'Invalid or expired link' }, { status: 404 });

    // イベント情報の表示と、出欠・アンケートの回答にのみ使用できるトークンを発行する（ログインセッションとは別に管理する）
    const [attendanceToken] = await issueAttendanceToken({
        user: attendance.user,
        eventId: attendance.eventId,
    });
    const response = new NextResponse(null, {
        status: 302,
        headers: { Location: resolveRedirectPath(redirectUrl, attendance.groupId, attendance.eventId) },
    });
    response.cookies.set(ATTENDANCE_TOKEN_COOKIE, attendanceToken, {
        maxAge: ATTENDANCE_TOKEN_TTL_SECONDS,
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        // メールのリンク（他サイトからの遷移）を経由したリダイレクト先でも送信されるよう Lax とする
        sameSite: 'lax',
    });
    return response;
}
