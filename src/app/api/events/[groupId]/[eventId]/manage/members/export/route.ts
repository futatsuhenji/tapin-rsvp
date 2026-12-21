// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import { notFound } from 'next/navigation';

import { asc, eq } from 'drizzle-orm';

import { AttendanceType } from '@/db/enums';
import { attendances, events } from '@/db/schema';
import { getDatabase } from '@/lib/database';
import { requireEventManager } from '@/utils/action';
import { buildContentDisposition, buildCsv } from '@/utils/csv';

import type { NextRequest } from 'next/server';


/** CSVエクスポート時の出欠の表記（管理ダッシュボードの表記に合わせる） */
const EXPORT_ATTENDANCE_LABELS: Record<AttendanceType, string> = {
    PRESENCE: '出席',
    PRESENCE_PARTIALLY: '遅刻・早退',
    ABSENCE: '欠席',
    UNANSWERED: '参加申込者',
};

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
                },
                with: { user: { columns: { id: true, name: true, email: true } } },
                orderBy: [asc(attendances.createdAt)],
            },
            receptions: { columns: { visitorId: true, isRecepted: true } },
            feeReceipts: { columns: { visitorId: true, amount: true, receipted: true } },
        },
    });
    if (!event) notFound();

    const receptionMap = new Map(event.receptions.map((reception) => [reception.visitorId, reception.isRecepted]));
    const feeMap = new Map(event.feeReceipts.map((fee) => [fee.visitorId, fee]));

    const csv = buildCsv([
        ['名前', 'メールアドレス', '出欠', 'コメント', '最終更新', '招待メール', '受付', '会費（円）', '徴収済み（円）'],
        ...event.attendances.map((attendance) => {
            const fee = feeMap.get(attendance.user.id);
            return [
                attendance.user.name,
                attendance.user.email,
                EXPORT_ATTENDANCE_LABELS[attendance.attendance ?? AttendanceType.UNANSWERED],
                attendance.comment,
                exportDateTimeFormat.format(attendance.updatedAt),
                attendance.isMailOpened ? '開封済み' : '未開封',
                receptionMap.get(attendance.user.id) ? '受付済み' : '未受付',
                fee?.amount,
                fee?.receipted,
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
