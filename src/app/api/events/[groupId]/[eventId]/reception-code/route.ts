/* eslint-disable unicorn/filename-case -- URL パスとして公開されているため */
// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import { NextResponse } from 'next/server';
import QRCode from 'qrcode';

import { and, eq } from 'drizzle-orm';

import { attendances, events } from '@/db/schema';
import { getDatabase } from '@/lib/database';
import { getJwtFromCookieStore } from '@/utils/auth';
import { buildReceptionCheckinUrl, issueReceptionCode } from '@/utils/receptionCode';

import type { NextRequest } from 'next/server';


// <img>のsrcとして読み込まれるため、Server ActionではなくRoute Handlerとして提供する。
// ログイン中の参加者の受付用QRコード（SVG画像）を返す。
export async function GET(
    _request: NextRequest,
    { params }: { params: Promise<{ groupId: string; eventId: string }> },
) {
    const { groupId, eventId } = await params;

    const jwt = await getJwtFromCookieStore();
    if (!jwt) return NextResponse.json({ message: 'Unauthorized' }, { status: 401 });

    const database = await getDatabase();
    const [attendance] = await database
        .select({ groupId: events.groupId })
        .from(attendances)
        .innerJoin(events, eq(events.id, attendances.eventId))
        .where(and(eq(attendances.eventId, eventId), eq(attendances.userId, jwt.user.id)));
    if (!attendance || attendance.groupId !== groupId) {
        return NextResponse.json({ message: 'Attendance not found' }, { status: 404 });
    }

    const url = buildReceptionCheckinUrl({
        origin: process.env.NEXT_PUBLIC_APP_URL!,
        groupId,
        eventId,
        code: await issueReceptionCode(eventId, jwt.user.id),
    });
    const svg = await QRCode.toString(url, { type: 'svg', errorCorrectionLevel: 'M', margin: 2 });
    return new Response(svg, {
        status: 200,
        headers: {
            'Content-Type': 'image/svg+xml; charset=utf-8',
            'Cache-Control': 'private, no-store',
        },
    });
}
