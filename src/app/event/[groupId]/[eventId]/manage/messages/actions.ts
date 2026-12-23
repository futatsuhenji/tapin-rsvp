// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use server';

import { and, asc, count, desc, eq, inArray, isNotNull, ne, or, sql } from 'drizzle-orm';
import { refresh } from 'next/cache';
import { z } from 'zod';

import { DirectMailForwarding } from '@/db/enums';
import { attendances, directMailForwards, directMails, users } from '@/db/schema';
import { getDatabase } from '@/lib/database';
import { failure, requireEventManager, success } from '@/utils/action';
import { isUnreadMessage } from '@/utils/directMail';
import { buildDirectMail } from '@/utils/directMailTemplates';
import { openEventMailSender } from '@/utils/eventMail';
import { getInboundMailConfig, getReplyAddress } from '@/utils/inboundMail';
import { describeSendFailure, recordDeliveryResults, sendMails } from '@/utils/mailSender';

import type { Database } from '@/lib/database';
import type { ActionResult } from '@/utils/action';


/** 1ページに表示するメッセージの数 */
const PAGE_SIZE = 50;

/** 一覧に表示する本文の長さ */
const EXCERPT_LENGTH = 100;

export type Conversation = {
    user: { id: string; name: string; email: string };
    unread: number;
    latest: {
        isReceived: boolean;
        isSenderMatched: boolean | null;
        title: string;
        excerpt: string;
        createdAt: string;
    };
};

export type MessageOverview = {
    /** 参加者からのメールを受信できるか */
    canReceive: boolean;
    /** やり取りのある参加者（新しい順） */
    conversations: Conversation[];
    participants: Array<{ id: string; name: string; email: string }>;
};

export type Message = {
    id: string;
    isReceived: boolean;
    title: string;
    content: string;
    createdAt: string;
    isUnread: boolean;
    /** 送信した管理者の名前（受信したメールの場合や、ユーザーが削除された場合は null） */
    administratorName: string | null;
    senderEmail: string | null;
    isSenderMatched: boolean | null;
    attachmentNames: string[];
    isTruncated: boolean;
    forwarding: DirectMailForwarding | null;
    /** 転送できなかった管理者の数 */
    failedForwards: number;
};

export type MessageThread = {
    canReceive: boolean;
    participant: { id: string; name: string; email: string; isRemoved: boolean };
    /** メッセージ（新しい順） */
    messages: Message[];
    /** 返信するときの件名の初期値 */
    replyTitle: string;
    hasOlder: boolean;
};


/**
 * メッセージのやり取りの一覧を取得する。
 *
 * @param groupId - グループID
 * @param eventId - イベントID
 * @returns やり取りの一覧と、メッセージを送れる参加者
 */
export async function getMessageOverview(groupId: string, eventId: string): Promise<MessageOverview> {
    await requireEventManager(groupId, eventId);
    const database = await getDatabase();
    const userColumns = { id: users.id, name: users.name, email: users.email };

    const latest = database
        .selectDistinctOn([directMails.userId], {
            userId: directMails.userId,
            isReceived: directMails.isReceived,
            isSenderMatched: directMails.isSenderMatched,
            title: directMails.title,
            excerpt: sql<string>`left(coalesce(${directMails.content}, ''), ${EXCERPT_LENGTH})`.as('excerpt'),
            createdAt: directMails.createdAt,
        })
        .from(directMails)
        .where(eq(directMails.eventId, eventId))
        .orderBy(directMails.userId, desc(directMails.createdAt))
        .as('latest');
    const [conversations, unreadCounts, participants, config] = await Promise.all([
        database
            .select({
                user: userColumns,
                isReceived: latest.isReceived,
                isSenderMatched: latest.isSenderMatched,
                title: latest.title,
                excerpt: latest.excerpt,
                createdAt: latest.createdAt,
            })
            .from(latest)
            .innerJoin(users, eq(users.id, latest.userId))
            .orderBy(desc(latest.createdAt)),
        database
            .select({ userId: directMails.userId, unread: count() })
            .from(directMails)
            .where(and(eq(directMails.eventId, eventId), isUnreadMessage))
            .groupBy(directMails.userId),
        database
            .select(userColumns)
            .from(attendances)
            .innerJoin(users, eq(users.id, attendances.userId))
            .where(eq(attendances.eventId, eventId))
            .orderBy(asc(users.name), asc(users.email)),
        getInboundMailConfig(),
    ]);
    const unreadByUser = new Map(unreadCounts.map(({ userId, unread }) => [userId, unread]));

    return {
        canReceive: config !== null,
        conversations: conversations.map(({ user, createdAt, ...message }) => ({
            user,
            unread: unreadByUser.get(user.id) ?? 0,
            latest: { ...message, createdAt: createdAt.toISOString() },
        })),
        participants,
    };
}


/**
 * メッセージをやり取りできる相手（参加者か、過去にやり取りのある人）を取得する。
 *
 * @param database - データベースクライアント
 * @param eventId - イベントID
 * @param userId - 相手のユーザーID
 * @returns 相手（このイベントと関係のない人の場合は `null`）
 */
async function findCorrespondent(
    database: Database,
    eventId: string,
    userId: string,
): Promise<MessageThread['participant'] | null> {
    const [user] = await database
        .select({ id: users.id, name: users.name, email: users.email })
        .from(users)
        .where(eq(users.id, userId));
    if (!user) return null;
    const [attendance] = await database
        .select({ userId: attendances.userId })
        .from(attendances)
        .where(and(eq(attendances.eventId, eventId), eq(attendances.userId, userId)));
    if (attendance) return { ...user, isRemoved: false };
    const [mail] = await database
        .select({ id: directMails.id })
        .from(directMails)
        .where(and(eq(directMails.eventId, eventId), eq(directMails.userId, userId)))
        .limit(1);
    return mail ? { ...user, isRemoved: true } : null;
}


/** 返信の対象とするメッセージの条件（別の人が送った可能性のあるメールや、自動送信メールには返信しない） */
const isReplyable = or(
    eq(directMails.isReceived, false),
    and(eq(directMails.isSenderMatched, true), ne(directMails.forwarding, DirectMailForwarding.AUTOMATIC)),
);


function buildReplyTitle(title: string | undefined): string {
    if (!title) return '';
    return /^re:/i.test(title) ? title : `Re: ${title}`;
}


/**
 * 参加者とのメッセージのやり取りを取得する。
 *
 * @param groupId - グループID
 * @param eventId - イベントID
 * @param userId - 参加者のユーザーID
 * @param page - 表示するページ（1が最も新しい）
 * @returns やり取り（このイベントの参加者でない場合は `null`）
 */
export async function getMessageThread(
    groupId: string,
    eventId: string,
    userId: string,
    page = 1,
): Promise<MessageThread | null> {
    await requireEventManager(groupId, eventId);
    const database = await getDatabase();
    const participant = await findCorrespondent(database, eventId, userId);
    if (!participant) return null;

    const isInThread = and(eq(directMails.eventId, eventId), eq(directMails.userId, userId));
    const mails = await database
        .select({ mail: directMails, administratorName: users.name })
        .from(directMails)
        .leftJoin(users, eq(users.id, directMails.administratorId))
        .where(isInThread)
        .orderBy(desc(directMails.createdAt), desc(directMails.id))
        .limit(PAGE_SIZE + 1)
        .offset((page - 1) * PAGE_SIZE);
    const shown = mails.slice(0, PAGE_SIZE);
    const failures = shown.length > 0
        ? await database
            .select({ mailId: directMailForwards.mailId, failed: count() })
            .from(directMailForwards)
            .where(and(
                inArray(directMailForwards.mailId, shown.map(({ mail }) => mail.id)),
                isNotNull(directMailForwards.failedAt),
            ))
            .groupBy(directMailForwards.mailId)
        : [];
    const failuresByMail = new Map(failures.map(({ mailId, failed }) => [mailId, failed]));
    const [latest] = await database
        .select({ title: directMails.title })
        .from(directMails)
        .where(and(isInThread, isReplyable))
        .orderBy(desc(directMails.createdAt), desc(directMails.id))
        .limit(1);

    return {
        canReceive: (await getInboundMailConfig()) !== null,
        participant,
        messages: shown.map(({ mail, administratorName }) => ({
            id: mail.id,
            isReceived: mail.isReceived,
            title: mail.title,
            content: mail.content ?? '',
            createdAt: mail.createdAt.toISOString(),
            isUnread: mail.isReceived && !mail.isMailOpened && mail.forwarding !== DirectMailForwarding.AUTOMATIC,
            administratorName,
            senderEmail: mail.senderEmail,
            isSenderMatched: mail.isSenderMatched,
            attachmentNames: mail.attachmentNames,
            isTruncated: mail.isTruncated,
            forwarding: mail.forwarding,
            failedForwards: failuresByMail.get(mail.id) ?? 0,
        })),
        replyTitle: buildReplyTitle(latest?.title),
        hasOlder: mails.length > PAGE_SIZE,
    };
}


/**
 * 参加者から届いたメッセージを既読にする。
 *
 * @param groupId - グループID
 * @param eventId - イベントID
 * @param messageIds - 画面に表示したメッセージのID
 */
export async function markMessagesAsRead(
    groupId: string,
    eventId: string,
    messageIds: string[],
): Promise<ActionResult> {
    await requireEventManager(groupId, eventId);
    const parsed = z.array(z.string().max(100)).min(1).max(PAGE_SIZE).safeParse(messageIds);
    if (!parsed.success) return failure('メッセージの指定が正しくありません');

    const database = await getDatabase();
    await database.update(directMails)
        .set({ isMailOpened: true })
        .where(and(eq(directMails.eventId, eventId), inArray(directMails.id, parsed.data), isUnreadMessage));
    refresh();
    return success();
}


/**
 * 参加者にメッセージを送信する。
 *
 * @param groupId - グループID
 * @param eventId - イベントID
 * @param userId - 参加者のユーザーID
 * @param title - 件名
 * @param content - 本文
 */
export async function sendMessage(
    groupId: string,
    eventId: string,
    userId: string,
    title: string,
    content: string,
): Promise<ActionResult> {
    const administrator = await requireEventManager(groupId, eventId);
    const parsed = z.object({
        userId: z.string().min(1).max(100),
        // 件名の改行は、メールのヘッダーに含められないため空白にする
        title: z.string().transform((value) => value.replaceAll(/\s+/g, ' ').trim()).pipe(z.string().min(1).max(200)),
        content: z.string().trim().min(1).max(20_000),
    }).safeParse({ userId, title, content });
    if (!parsed.success) return failure('件名（200文字まで）と本文（20,000文字まで）を入力してください');

    const database = await getDatabase();
    const participant = await findCorrespondent(database, eventId, parsed.data.userId);
    if (!participant) return failure('参加者が見つかりません');

    const [received] = await database
        .select({ messageId: directMails.messageId })
        .from(directMails)
        .where(and(
            eq(directMails.eventId, eventId),
            eq(directMails.userId, participant.id),
            isNotNull(directMails.messageId),
            isReplyable,
        ))
        .orderBy(desc(directMails.createdAt))
        .limit(1);
    const threadHeaders = received?.messageId
        ? { inReplyTo: received.messageId, references: received.messageId }
        : {};
    const replyTo = await getReplyAddress(database, eventId, participant.id);

    const opened = await openEventMailSender(database, eventId);
    if (!opened.ok) return opened;
    const sender = opened.data;
    const result = await sendMails(sender, [{
        key: participant.id,
        message: {
            to: participant.email,
            replyTo,
            subject: parsed.data.title,
            ...threadHeaders,
            ...buildDirectMail(parsed.data.content, replyTo !== undefined),
        },
    }]).finally(() => sender.close());
    await recordDeliveryResults(eventId, result);
    if (result.sent.length === 0) {
        return failure(describeSendFailure(result.failed.map(({ error }) => error), 'メッセージの送信に失敗しました'));
    }

    await database.insert(directMails).values({
        eventId,
        userId: participant.id,
        administratorId: administrator.id,
        title: parsed.data.title,
        content: parsed.data.content,
    });
    refresh();
    return success();
}
