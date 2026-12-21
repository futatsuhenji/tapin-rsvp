// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use server';

import { z } from 'zod';

import { AttendanceType } from '@/generated/prisma/enums';
import { getPrismaClient } from '@/lib/prisma';
import { failure, requireEventManager, success } from '@/utils/action';
import { getEventMailSender, textToHtml } from '@/utils/eventMail';
import { recordDeliveryResults, sendMails } from '@/utils/mailSender';

import type { PrismaClient } from '@/generated/prisma/client';
import type { ActionResult } from '@/utils/action';


export type MailTarget = 'all' | 'planned' | 'attended';


/**
 * 送信対象のメールアドレスを収集する。
 *
 * @param prisma - Prismaクライアント
 * @param eventId - イベントID
 * @param target - 送信対象
 * @returns メールアドレスをキーとする送信対象
 */
async function collectRecipients(
    prisma: PrismaClient,
    eventId: string,
    target: MailTarget,
): Promise<Map<string, { id: string; name: string; email: string }>> {
    const checkedInTargets = target === 'attended'
        ? await prisma.reception.findMany({
            where: { eventId, isRecepted: true },
            select: { visitor: { select: { id: true, name: true, email: true } } },
        })
        : [];

    // 受付記録がない場合は、参加予定者を参加者とみなす。
    const plannedTargets = target === 'attended' && checkedInTargets.length > 0
        ? []
        : await prisma.attendance.findMany({
            where: {
                eventId,
                ...(target === 'all'
                    ? {}
                    : { attendance: { in: [AttendanceType.PRESENCE, AttendanceType.PRESENCE_PARTIALLY] } }),
            },
            select: { user: { select: { id: true, name: true, email: true } } },
        });

    const recipients = new Map<string, { id: string; name: string; email: string }>();
    for (const user of [...checkedInTargets.map(({ visitor }) => visitor), ...plannedTargets.map(({ user }) => user)]) {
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

    const prisma = await getPrismaClient();
    const event = await prisma.event.findUniqueOrThrow({ where: { id: eventId }, select: { endsAt: true } });

    const hasEnded = event.endsAt ? event.endsAt <= new Date() : false;
    if (target === 'planned' && hasEnded) {
        return failure('イベント終了後は「参加予定者」を選択できません');
    }
    if (target === 'attended' && !hasEnded) {
        return failure('イベント終了後のみ「参加者」を選択できます');
    }

    const recipients = await collectRecipients(prisma, eventId, parsed.data.target);
    if (recipients.size === 0) return failure('送信対象がありません');

    const sender = await getEventMailSender(prisma, eventId);
    const html = `<!DOCTYPE html><html lang="ja"><body><div style="font-size:14px;line-height:1.7;">${textToHtml(parsed.data.content, 12)}</div></body></html>`;

    const result = await sendMails(
        sender,
        [...recipients.values()].map((recipient) => ({
            key: recipient.id,
            message: { to: recipient.email, subject: parsed.data.title, text: parsed.data.content, html },
        })),
    ).finally(() => sender.close());

    const undeliverable = await recordDeliveryResults(eventId, result);

    if (result.sent.length === 0) return failure('メールの送信に失敗しました');
    return success({ recipients: result.sent.length, failed: result.failed.length, undeliverable });
}
