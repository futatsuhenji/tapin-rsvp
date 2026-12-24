// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import 'server-only';

import { and, asc, eq } from 'drizzle-orm';

import { AttendanceType } from '@/db/enums';
import { attendances, events, users } from '@/db/schema';
import { getDatabase } from '@/lib/database';
import { TIME_ZONE } from '@/utils/dateTime';
import { getEventMailSender } from '@/utils/eventMail';
import { recordDeliveryResults, sendMails } from '@/utils/mailSender';
import { buildReminderMail } from '@/utils/mailTemplates';


const dateTimeFormat = new Intl.DateTimeFormat('ja-JP', {
    timeZone: TIME_ZONE,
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
 * リマインドの対象（招待メールを送信済みで、まだ回答していない参加者）を取得する。
 *
 * 招待メールが未送信の参加者（`attendance` が `null`）は対象外とする。
 *
 * @param eventId - イベントID
 * @returns リマインドの対象
 */
export async function findReminderTargets(eventId: string) {
    const database = await getDatabase();
    return database
        .select({
            secret: attendances.secret,
            user: { id: users.id, email: users.email, name: users.name },
        })
        .from(attendances)
        .innerJoin(users, eq(users.id, attendances.userId))
        .where(and(eq(attendances.eventId, eventId), eq(attendances.attendance, AttendanceType.UNANSWERED)))
        .orderBy(asc(attendances.createdAt));
}


/**
 * リマインドの送信に必要なイベントの情報を取得する。
 *
 * @param eventId - イベントID
 * @returns イベント（存在しない場合は `undefined`）
 */
export async function findReminderEvent(eventId: string) {
    const database = await getDatabase();
    return database.query.events.findFirst({
        where: eq(events.id, eventId),
        columns: {
            id: true,
            groupId: true,
            name: true,
            place: true,
            startsAt: true,
            endsAt: true,
            registrationEndsAt: true,
        },
        with: { eventMail: { columns: { title: true } } },
    });
}

/** リマインドの送信に必要なイベントの情報 */
export type ReminderEvent = NonNullable<Awaited<ReturnType<typeof findReminderEvent>>>;


/**
 * イベントの状態から、リマインドを送信できない理由を返す。
 *
 * @param event - イベント
 * @returns 送信できない理由（送信できる場合は `null`）
 */
export function getUnavailableReason(
    event: Pick<ReminderEvent, 'registrationEndsAt' | 'eventMail'>,
): string | null {
    if (!event.eventMail) return '招待メールが作成されていない';
    if (event.registrationEndsAt && event.registrationEndsAt < new Date()) return '回答期限を過ぎています';
    return null;
}


/**
 * 未回答の参加者にリマインドメールを送信する。
 *
 * 送信できる状態かどうか（`getUnavailableReason`）は、呼び出し元で確認すること。
 *
 * @param event - イベント
 * @param message - 本文に追記するメッセージ
 * @returns 送信対象の人数、送信に成功・失敗した件数、送信時に発生したエラー
 * @throws イベントの送信元を使用できない場合は `MailSenderUnavailableError` を投げる
 */
export async function sendReminderMails(
    event: ReminderEvent,
    message?: string,
): Promise<{ total: number; sent: number; failed: number; errors: unknown[] }> {
    const targets = await findReminderTargets(event.id);
    if (targets.length === 0) return { total: 0, sent: 0, failed: 0, errors: [] };

    const schedule = [formatDateTime(event.startsAt), formatDateTime(event.endsAt)].filter(Boolean).join(' 〜 ');
    const deadline = formatDateTime(event.registrationEndsAt);
    const subject = `【リマインド】${event.eventMail?.title ?? event.name}`;
    const sender = await getEventMailSender(await getDatabase(), event.id);

    const result = await sendMails(
        sender,
        targets.map(({ secret, user }) => ({
            key: user.id,
            message: {
                to: user.email,
                subject,
                ...buildReminderMail({
                    origin: process.env.NEXT_PUBLIC_APP_URL!,
                    groupId: event.groupId,
                    eventId: event.id,
                    token: secret,
                    userName: user.name,
                    eventName: event.name,
                    schedule,
                    place: event.place,
                    deadline,
                    message,
                }),
            },
        })),
    ).finally(() => sender.close());

    try {
        await recordDeliveryResults(event.id, result);
    } catch (e) {
        // メールは送信済みのため、記録の失敗を送信の失敗として扱わない
        console.error('Failed to record reminder delivery results:', e);
    }

    return {
        total: targets.length,
        sent: result.sent.length,
        failed: result.failed.length,
        errors: result.failed.map(({ error }) => error),
    };
}
