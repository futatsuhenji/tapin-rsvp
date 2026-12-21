// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use server';

import { and, asc, eq } from 'drizzle-orm';
import { z } from 'zod';

import { AttendanceType } from '@/db/enums';
import { attendances, events, users } from '@/db/schema';
import { getDatabase } from '@/lib/database';
import { failure, requireEventManager, success } from '@/utils/action';
import { buildAttendanceLink } from '@/utils/attendance';
import { DefaultMailHtml } from '@/utils/defaultMailHtml';
import { getEventMailSender, textToHtml } from '@/utils/eventMail';

import type { ActionResult } from '@/utils/action';


/** リマインドの送信状況 */
export type ReminderStatus = {
    targets: number;
    registrationEndsAt: string | null;
    unavailableReason: string | null;
};

/** リマインドの送信結果 */
export type ReminderResult = {
    message: string;
    total: number;
    sent: number;
    failed: number;
};

type ReminderContent = {
    userName: string;
    eventName: string;
    schedule: string;
    place: string | null;
    deadline: string | null;
    message?: string;
};


const dateTimeFormat = new Intl.DateTimeFormat('ja-JP', {
    timeZone: 'Asia/Tokyo',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
});

function formatDateTime(value: Date | null): string | null {
    return value ? dateTimeFormat.format(value) : null;
}


/**
 * リマインドメールの本文（プレーンテキスト）を生成する。
 *
 * @param content - 本文に記載する内容
 * @returns 本文
 */
function buildReminderText(content: ReminderContent): string {
    return [
        `${content.userName} 様`,
        '',
        `「${content.eventName}」の出欠のご回答がまだ確認できておりません。`,
        content.deadline
            ? `お手数ですが、回答期限（${content.deadline}）までに下のボタンからご回答ください。`
            : 'お手数ですが、下のボタンからご回答ください。',
        ...(content.message ? ['', content.message] : []),
        '',
        ...(content.schedule ? [`日時: ${content.schedule}`] : []),
        ...(content.place ? [`場所: ${content.place}`] : []),
    ].join('\n');
}


/**
 * リマインドの対象（招待メールを送信済みで、まだ回答していない参加者）を取得する。
 *
 * 招待メールが未送信の参加者（`attendance` が `null`）は対象外とする。
 *
 * @param eventId - イベントID
 * @returns リマインドの対象
 */
async function findReminderTargets(eventId: string) {
    const database = await getDatabase();
    return database
        .select({
            secret: attendances.secret,
            user: { email: users.email, name: users.name },
        })
        .from(attendances)
        .innerJoin(users, eq(users.id, attendances.userId))
        .where(and(eq(attendances.eventId, eventId), eq(attendances.attendance, AttendanceType.UNANSWERED)))
        .orderBy(asc(attendances.createdAt));
}


/**
 * イベントの状態から、リマインドを送信できない理由を返す。
 *
 * @param event - イベント
 * @returns 送信できない理由（送信できる場合は `null`）
 */
function getUnavailableReason(event: { registrationEndsAt: Date | null; eventMail: unknown }): string | null {
    if (!event.eventMail) return '招待メールが作成されていません';
    if (event.registrationEndsAt && event.registrationEndsAt < new Date()) return '回答期限を過ぎています';
    return null;
}


/**
 * リマインドの送信状況（対象人数・送信できない理由）を取得する。
 *
 * @param groupId - グループID
 * @param eventId - イベントID
 * @returns 送信状況
 */
export async function getReminderStatus(groupId: string, eventId: string): Promise<ReminderStatus> {
    await requireEventManager(groupId, eventId);
    const database = await getDatabase();
    const event = await database.query.events.findFirst({
        where: eq(events.id, eventId),
        columns: { registrationEndsAt: true },
        with: { eventMail: { columns: { title: true } } },
    });
    if (!event) throw new Error('Event not found');
    const targets = await findReminderTargets(eventId);
    return {
        targets: targets.length,
        registrationEndsAt: event.registrationEndsAt?.toISOString() ?? null,
        unavailableReason: getUnavailableReason(event),
    };
}


/**
 * 未回答の参加者にリマインドメールを送信する。
 *
 * @param groupId - グループID
 * @param eventId - イベントID
 * @param message - 本文に追記するメッセージ
 * @returns 送信結果
 */
export async function sendReminder(
    groupId: string,
    eventId: string,
    message?: string,
): Promise<ActionResult<ReminderResult>> {
    await requireEventManager(groupId, eventId);
    const parsed = z.string().trim().max(2000).optional().safeParse(message);
    if (!parsed.success) return failure('メッセージは2000文字以内で入力してください');

    const database = await getDatabase();
    const event = await database.query.events.findFirst({
        where: eq(events.id, eventId),
        columns: {
            name: true,
            place: true,
            startsAt: true,
            endsAt: true,
            registrationEndsAt: true,
        },
        with: { eventMail: { columns: { title: true } } },
    });
    if (!event) throw new Error('Event not found');

    const unavailableReason = getUnavailableReason(event);
    if (unavailableReason || !event.eventMail) return failure(unavailableReason ?? '招待メールが作成されていません');

    const targets = await findReminderTargets(eventId);
    if (targets.length === 0) return failure('未回答の参加者がいません');

    const origin = process.env.NEXT_PUBLIC_APP_URL!;
    const schedule = [formatDateTime(event.startsAt), formatDateTime(event.endsAt)].filter(Boolean).join(' 〜 ');
    const deadline = formatDateTime(event.registrationEndsAt);
    const subject = `【リマインド】${event.eventMail.title}`;
    const sender = await getEventMailSender(database, eventId);

    let sent = 0;
    let failed = 0;
    try {
        for (const target of targets) {
            const link = (action: 'attend' | 'absence') =>
                buildAttendanceLink({ origin, groupId, eventId, token: target.secret, action });
            const text = buildReminderText({
                userName: target.user.name,
                eventName: event.name,
                schedule,
                place: event.place,
                deadline,
                message: parsed.data || undefined,
            });
            // 招待メールと同様に、開封確認を兼ねてロゴ画像を表示する
            const trackingImage = [
                `<img src="${origin}/api/events/${groupId}/${eventId}/open?token=${target.secret}"`,
                'alt="Tap\'n logo" style="display:block;margin:24px auto 0;width:160px;height:auto;" />',
            ].join(' ');
            const html = DefaultMailHtml(textToHtml(text), link('attend'), link('absence'));

            try {
                await sender.transporter.sendMail({
                    from: sender.from,
                    to: target.user.email,
                    subject,
                    html: `<!DOCTYPE html><html lang="ja"><body>${html}${trackingImage}</body></html>`,
                    text: `${text}\n\n出席: ${link('attend')}\n欠席: ${link('absence')}`,
                });
                sent += 1;
            } catch (e) {
                console.error(`Failed to send reminder to ${target.user.email}:`, e);
                failed += 1;
            }
        }
    } finally {
        sender.close();
    }

    if (sent === 0) return failure('リマインドの送信に失敗しました');
    return success({
        message: failed > 0
            ? `${sent}名にリマインドを送信しました（${failed}件は送信に失敗しました）`
            : `${sent}名にリマインドを送信しました`,
        total: targets.length,
        sent,
        failed,
    });
}
