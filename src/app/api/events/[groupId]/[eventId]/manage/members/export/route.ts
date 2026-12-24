// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import { notFound } from 'next/navigation';

import { asc, eq } from 'drizzle-orm';

import { AttendanceType } from '@/db/enums';
import { attendances, events } from '@/db/schema';
import { getDatabase } from '@/lib/database';
import { requireEventManager } from '@/utils/action';
import { RECEPTION_ATTENDANCE_LABELS } from '@/utils/attendanceLabels';
import { buildContentDisposition, buildCsv } from '@/utils/csv';
import { collectDetailLabels } from '@/utils/participantDetails';

import type { NextRequest } from 'next/server';


const exportDateTimeFormat = new Intl.DateTimeFormat('ja-JP', {
    timeZone: 'Asia/Tokyo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
});


// ファイルのダウンロードとして開かれるため、Server ActionではなくRoute Handlerとして提供する。
export async function GET(
    _request: NextRequest,
    { params }: { params: Promise<{ groupId: string; eventId: string }> },
) {
    const { groupId, eventId } = await params;
    await requireEventManager(groupId, eventId);

    const database = await getDatabase();
    const event = await database.query.events.findFirst({
        where: eq(events.id, eventId),
        columns: { name: true },
        with: {
            attendances: {
                columns: {
                    attendance: true,
                    comment: true,
                    isMailOpened: true,
                    updatedAt: true,
                    details: true,
                },
                with: { user: { columns: { id: true, name: true, email: true } } },
                orderBy: [asc(attendances.createdAt), asc(attendances.userId)],
            },
            receptions: { columns: { visitorId: true, isRecepted: true } },
            feeReceipts: { columns: { visitorId: true, amount: true, receipted: true } },
        },
    });
    if (!event) notFound();

    const receptionMap = new Map(event.receptions.map((reception) => [reception.visitorId, reception.isRecepted]));
    const feeMap = new Map(event.feeReceipts.map((fee) => [fee.visitorId, fee]));

    const detailLabels = collectDetailLabels(event.attendances);

    const csv = buildCsv([
        [
            '名前', 'メールアドレス', '出欠', 'コメント', '最終更新', '招待メール', '受付', '会費（円）', '徴収済み（円）',
            ...detailLabels,
        ],
        ...event.attendances.map((attendance) => {
            const fee = feeMap.get(attendance.user.id);
            const details = new Map(attendance.details.map(({ label, value }) => [label, value]));
            return [
                attendance.user.name,
                attendance.user.email,
                RECEPTION_ATTENDANCE_LABELS[attendance.attendance ?? AttendanceType.UNANSWERED],
                attendance.comment,
                exportDateTimeFormat.format(attendance.updatedAt),
                attendance.isMailOpened ? '開封済み' : '未開封',
                receptionMap.get(attendance.user.id) ? '受付済み' : '未受付',
                fee?.amount,
                fee?.receipted,
                ...detailLabels.map((label) => details.get(label)),
            ];
        }),
    ]);

    return new Response(csv, {
        status: 200,
        headers: {
            'Content-Type': 'text/csv; charset=utf-8',
            'Content-Disposition': buildContentDisposition(`${event.name}_参加者一覧.csv`, 'participants.csv'),
            'Cache-Control': 'no-store',
        },
    });
}
