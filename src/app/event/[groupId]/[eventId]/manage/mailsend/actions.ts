// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use server';

import { and, eq, inArray } from 'drizzle-orm';
import { z } from 'zod';

import { AttendanceType } from '@/db/enums';
import { attendances, events, receptions, users } from '@/db/schema';
import { getDatabase } from '@/lib/database';
import { failure, requireEventManager, success } from '@/utils/action';
import { openEventMailSender } from '@/utils/eventMail';
import { getReplyAddresses } from '@/utils/inboundMail';
import { describeSendFailure, recordDeliveryResults, sendMails } from '@/utils/mailSender';
import { buildAnnouncementMail } from '@/utils/mailTemplates';

import type { Database } from '@/lib/database';
import type { ActionResult } from '@/utils/action';


export type MailTarget = 'all' | 'planned' | 'attended';


/**
 * 送信対象のメールアドレスを収集する。
 *
 * @param database - データベースクライアント
 * @param eventId - イベントID
 * @param target - 送信対象
 * @returns メールアドレスをキーとする送信対象
 */
async function collectRecipients(
    database: Database,
    eventId: string,
    target: MailTarget,
): Promise<Map<string, { id: string; name: string; email: string }>> {
    const userColumns = { id: users.id, name: users.name, email: users.email };
    const checkedInTargets = target === 'attended'
        ? await database
            .select(userColumns)
            .from(receptions)
            .innerJoin(users, eq(users.id, receptions.visitorId))
            .where(and(eq(receptions.eventId, eventId), eq(receptions.isRecepted, true)))
        : [];

    const plannedCondition = target === 'all'
        ? undefined
        : inArray(attendances.attendance, [AttendanceType.PRESENCE, AttendanceType.PRESENCE_PARTIALLY]);
    // 受付記録がない場合は、参加予定者を参加者とみなす。
    const plannedTargets = target === 'attended' && checkedInTargets.length > 0
        ? []
        : await database
            .select(userColumns)
            .from(attendances)
            .innerJoin(users, eq(users.id, attendances.userId))
            .where(and(eq(attendances.eventId, eventId), plannedCondition));

    const recipients = new Map<string, { id: string; name: string; email: string }>();
    for (const user of [...checkedInTargets, ...plannedTargets]) {
        if (user.email && !recipients.has(user.email)) recipients.set(user.email, user);
    }

    return recipients;
}


/**
 * イベントの参加者にメールを一斉送信する。
 *
 * @param groupId - グループID
 * @param eventId - イベントID
 * @param title - 件名
 * @param content - 本文
 * @param target - 送信対象（全員・参加予定者・参加者）
 * @returns 送信件数と、送信に失敗した件数
 */
export async function sendMemberMail(
    groupId: string,
    eventId: string,
    title: string,
    content: string,
    target: MailTarget,
): Promise<ActionResult<{ recipients: number; failed: number; undeliverable: number }>> {
    await requireEventManager(groupId, eventId);
    const parsed = z.object({
        title: z.string().trim().min(1),
        content: z.string().trim().min(1),
        target: z.enum(['all', 'planned', 'attended']),
    }).safeParse({ title, content, target });
    if (!parsed.success) return failure('件名と本文を入力してください');

    const database = await getDatabase();
    const [event] = await database.select({ endsAt: events.endsAt }).from(events).where(eq(events.id, eventId));
    if (!event) throw new Error('Event not found');

    const hasEnded = event.endsAt ? event.endsAt <= new Date() : false;
    if (target === 'planned' && hasEnded) {
        return failure('イベント終了後は「参加予定者」を選択できません');
    }
    if (target === 'attended' && !hasEnded) {
        return failure('イベント終了後のみ「参加者」を選択できます');
    }

    const recipients = await collectRecipients(database, eventId, parsed.data.target);
    if (recipients.size === 0) return failure('送信対象がありません');

    const replyAddresses = await getReplyAddresses(database, eventId, [...recipients.values()].map(({ id }) => id));
    const opened = await openEventMailSender(database, eventId);
    if (!opened.ok) return opened;
    const sender = opened.data;
    const body = buildAnnouncementMail(parsed.data.content);

    const result = await sendMails(
        sender,
        [...recipients.values()].map((recipient) => ({
            key: recipient.id,
            message: {
                to: recipient.email,
                replyTo: replyAddresses.get(recipient.id),
                subject: parsed.data.title,
                ...body,
            },
        })),
    ).finally(() => sender.close());

    const undeliverable = await recordDeliveryResults(eventId, result);

    if (result.sent.length === 0) {
        return failure(describeSendFailure(result.failed.map(({ error }) => error), 'メールの送信に失敗しました'));
    }
    return success({ recipients: result.sent.length, failed: result.failed.length, undeliverable });
}
