// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use server';

import { and, asc, eq } from 'drizzle-orm';
import { z } from 'zod';

import { AttendanceType } from '@/db/enums';
import { attendances, events, users } from '@/db/schema';
import { getDatabase } from '@/lib/database';
import { failure, requireEventManager, success } from '@/utils/action';
import { openEventMailSender } from '@/utils/eventMail';
import { getReplyAddresses } from '@/utils/inboundMail';
import { describeSendFailure } from '@/utils/mailSender';
import { buildReminderMail } from '@/utils/mailTemplates';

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
            user: { id: users.id, email: users.email, name: users.name },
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
    const replyAddresses = await getReplyAddresses(database, eventId, targets.map(({ user }) => user.id));
    const opened = await openEventMailSender(database, eventId);
    if (!opened.ok) return opened;
    const sender = opened.data;

    let sent = 0;
    const errors: unknown[] = [];
    try {
        for (const target of targets) {
            const body = buildReminderMail({
                origin,
                groupId,
                eventId,
                token: target.secret,
                userName: target.user.name,
                eventName: event.name,
                schedule,
                place: event.place,
                deadline,
                message: parsed.data || undefined,
            });

            try {
                await sender.transporter.sendMail({
                    from: sender.from,
                    to: target.user.email,
                    replyTo: replyAddresses.get(target.user.id),
                    subject,
                    ...body,
                });
                sent += 1;
            } catch (e) {
                console.error(`Failed to send reminder to ${target.user.email}:`, e);
                errors.push(e);
            }
        }
    } finally {
        sender.close();
    }

    const failed = errors.length;
    if (sent === 0) return failure(describeSendFailure(errors, 'リマインドの送信に失敗しました'));
    return success({
        message: failed > 0
            ? `${sent}名にリマインドを送信しました（${failed}件は送信に失敗しました）`
            : `${sent}名にリマインドを送信しました`,
        total: targets.length,
        sent,
        failed,
    });
}
