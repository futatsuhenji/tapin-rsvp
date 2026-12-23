// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import 'server-only';

import { and, asc, eq, isNull, lte, sql } from 'drizzle-orm';

import { DirectMailForwarding } from '@/db/enums';
import { directMailForwards, directMails, events, users } from '@/db/schema';
import { getDatabase } from '@/lib/database';
import { buildForwardedMail } from '@/utils/directMailTemplates';
import { findForwardingRecipients } from '@/utils/eventAdministrators';
import { getEventMailSender } from '@/utils/eventMail';
import { isPermanentDeliveryFailure, sendMails } from '@/utils/mailSender';
import { MailSenderUnavailableError } from '@/utils/mailSenderError';

import type { MailSender } from '@/utils/eventMail';


/**
 * 送信が中断されたとみなすまでの時間（分）。
 *
 * 送信中にサーバーが停止した場合は、この時間が過ぎた後に送信し直す。
 * 1通の送信がタイムアウトするまでの時間より長くする。
 */
const SENDING_TIMEOUT_MINUTES = 15;

/** 送信に失敗したときに、送信し直すまでの時間（分）。すべて失敗した場合は転送を諦める */
const RETRY_DELAYS_MINUTES = [1, 5, 30, 120, 360];

/** 宛先ではなく、送信元のメールサーバーに原因があるエラーのコード */
const SENDER_ERROR_CODES = new Set(['ECONNECTION', 'ETIMEDOUT', 'ESOCKET', 'EDNS', 'EAUTH', 'ENOAUTH', 'ETLS']);

type Forward = { id: string; mailId: string; userId: string; attempts: number };

/** 送信元（使用できない場合は、発生したエラー） */
type SenderState = { sender?: MailSender; error?: unknown };


/**
 * 送信する転送を1件確保する。
 *
 * 複数のプロセスが同時に実行しても同じ転送を二重に送信しないよう、行をロックして、次に送信してよい日時を先へ進める。
 *
 * @returns 確保した転送（なければ `undefined`）
 */
async function claimForward(): Promise<Forward | undefined> {
    const database = await getDatabase();
    return database.transaction(async (tx) => {
        const [due] = await tx
            .select({ id: directMailForwards.id })
            .from(directMailForwards)
            .where(and(
                isNull(directMailForwards.sentAt),
                isNull(directMailForwards.failedAt),
                lte(directMailForwards.nextAttemptAt, sql`now()`),
            ))
            .orderBy(asc(directMailForwards.nextAttemptAt))
            .limit(1)
            .for('update', { skipLocked: true });
        if (!due) return;
        const [claimed] = await tx.update(directMailForwards)
            .set({
                attempts: sql`${directMailForwards.attempts} + 1`,
                nextAttemptAt: sql`now() + ${SENDING_TIMEOUT_MINUTES} * interval '1 minute'`,
            })
            .where(eq(directMailForwards.id, due.id))
            .returning({
                id: directMailForwards.id,
                mailId: directMailForwards.mailId,
                userId: directMailForwards.userId,
                attempts: directMailForwards.attempts,
            });
        return claimed;
    });
}


function isSenderError(error: unknown): boolean {
    return error instanceof MailSenderUnavailableError
        || SENDER_ERROR_CODES.has(String((error as { code?: unknown } | null)?.code));
}


/** 送信の失敗を記録し、送信し直す日時を決める */
async function recordFailure({ id, attempts }: Forward, error: unknown): Promise<void> {
    const database = await getDatabase();
    const delay = isPermanentDeliveryFailure(error) ? undefined : RETRY_DELAYS_MINUTES[attempts - 1];
    await database.update(directMailForwards)
        .set(delay === undefined
            ? { failedAt: new Date() }
            : { nextAttemptAt: sql`now() + ${delay} * interval '1 minute'` })
        .where(eq(directMailForwards.id, id));
}


/**
 * 確保した1件を転送する。
 *
 * @param forward - 転送
 * @param senders - イベントごとの送信元（同じイベントの転送で使い回す）
 */
async function sendForward(forward: Forward, senders: Map<string, SenderState>): Promise<void> {
    const database = await getDatabase();
    const [mail] = await database
        .select({
            eventId: directMails.eventId,
            userId: directMails.userId,
            title: directMails.title,
            content: directMails.content,
            senderEmail: directMails.senderEmail,
            isSenderMatched: directMails.isSenderMatched,
            attachmentNames: directMails.attachmentNames,
            isTruncated: directMails.isTruncated,
            forwarding: directMails.forwarding,
            event: { name: events.name, groupId: events.groupId },
            participantName: users.name,
        })
        .from(directMails)
        .innerJoin(events, eq(events.id, directMails.eventId))
        .innerJoin(users, eq(users.id, directMails.userId))
        .where(eq(directMails.id, forward.mailId));
    // 送信までの間に管理者ではなくなった人には転送しない
    const recipients = mail ? await findForwardingRecipients(database, mail.eventId) : [];
    const recipient = recipients.find(({ id }) => id === forward.userId);
    if (!mail || !recipient) {
        await database.delete(directMailForwards).where(eq(directMailForwards.id, forward.id));
        return;
    }

    let state = senders.get(mail.eventId);
    if (!state) {
        try {
            state = { sender: await getEventMailSender(database, mail.eventId) };
        } catch (e) {
            state = { error: e };
        }
        senders.set(mail.eventId, state);
    }
    // 送信元に問題があるイベントのために、他のイベントの転送を待たせない
    if (state.error || !state.sender) {
        await recordFailure(forward, state.error);
        return;
    }

    const origin = process.env.NEXT_PUBLIC_APP_URL!;
    const participantName = mail.participantName.replaceAll(/\s+/g, ' ');
    const { failed } = await sendMails(state.sender, [{
        key: forward.id,
        message: {
            to: recipient.email,
            subject: `【${mail.event.name}】${participantName} さんからのメッセージ: ${mail.title}`,
            // 送信し直したときに、同じメールとして扱われるようにする
            messageId: `<forward-${forward.id}@${new URL(origin).hostname}>`,
            // 不在通知などの自動応答が返らないようにする
            headers: { 'Auto-Submitted': 'auto-generated' },
            ...buildForwardedMail({
                eventName: mail.event.name,
                participantName,
                mail,
                threadUrl: `${origin}/event/${mail.event.groupId}/${mail.eventId}/manage/messages/${mail.userId}`,
                isLast: mail.forwarding === DirectMailForwarding.ENABLED_LAST,
            }),
        },
    }]);
    if (failed.length === 0) {
        await database.update(directMailForwards)
            .set({ sentAt: new Date() })
            .where(eq(directMailForwards.id, forward.id));
        return;
    }
    if (isSenderError(failed[0].error)) state.error = failed[0].error;
    await recordFailure(forward, failed[0].error);
}


/**
 * 予約された転送をすべて送信する。
 *
 * 転送先ごとに送信するため、1人への転送に失敗しても、他の管理者への転送には影響しない。
 */
export async function sendPendingForwards(): Promise<void> {
    const senders = new Map<string, SenderState>();
    try {
        for (let forward = await claimForward(); forward; forward = await claimForward()) {
            await sendForward(forward, senders);
        }
    } finally {
        for (const { sender } of senders.values()) sender?.close();
    }
}
