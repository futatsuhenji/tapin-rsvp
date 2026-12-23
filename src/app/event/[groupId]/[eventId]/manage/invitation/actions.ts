// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-FileCopyrightText: 2026 iise2xqyz <iise2xqyz@gmail.com>
// SPDX-License-Identifier: AGPL-3.0-only

'use server';

import { and, eq, inArray, isNull } from 'drizzle-orm';
import { refresh } from 'next/cache';
import { z } from 'zod';

import { AttendanceType } from '@/db/enums';
import { attendances, eventGmailSettings, eventMails, eventSmtpSettings, events, users } from '@/db/schema';
import { PgErrorCode, getDatabase, isPgError } from '@/lib/database';
import { failure, requireEventManager, success } from '@/utils/action';
import { openEventMailSender } from '@/utils/eventMail';
import { isInvitationSent } from '@/utils/invitation';
import { describeSendFailure, findSenderProblem, recordDeliveryResults, sendMails } from '@/utils/mailSender';
import { buildInvitationMail } from '@/utils/mailTemplates';

import type { JSONContent } from '@tiptap/react';
import type { ActionResult } from '@/utils/action';
import type { MailMessage } from '@/utils/mailSender';


export type Invitation = {
    title: string;
    content: string;
    customJson: JSONContent | null;
    customHtml: string;
    isSent: boolean;
};

export type InvitationInput = {
    title?: string;
    content?: string;
    customJson?: JSONContent | null;
    customHtml?: string;
};

/** 招待メールの送信結果 */
export type SendSummary = {
    total: number;
    sent: number;
    failed: number;
    /** 宛先不明などの恒久的なエラーで届かなかった件数（`failed` の内数） */
    undeliverable: number;
    /** 送信元に原因がある場合の、原因と対処（なければ `null`） */
    senderProblem: string | null;
};

export type SmtpSetting = {
    /** 送信元として使用しているか（`false` でも、保存した値が残っていることがある） */
    enabled: boolean;
    host?: string;
    port?: number;
    secure?: boolean;
    user?: string;
    fromName?: string | null;
    fromEmail?: string | null;
    hasPassword: boolean;
};

export type SmtpSettingInput = {
    enabled: boolean;
    host?: string;
    port?: number;
    secure?: boolean;
    user?: string;
    password?: string;
    fromName?: string;
    fromEmail?: string;
};

type CustomMail = { json?: JSONContent; html?: string | null };

const smtpSchema = z.object({
    enabled: z.boolean(),
    host: z.string().trim().min(1).optional(),
    port: z.number().int().positive().optional(),
    secure: z.boolean().optional(),
    user: z.string().trim().min(1).optional(),
    password: z.string().trim().min(1).optional(),
    fromName: z.string().trim().max(255).optional(),
    fromEmail: z.union([z.literal(''), z.email()]).optional(),
});


function toCustomJson(customJson: JSONContent, customHtml?: string): CustomMail {
    return { json: customJson, html: customHtml ?? null };
}


/**
 * 招待メールを取得する。
 *
 * @param groupId - グループID
 * @param eventId - イベントID
 * @returns 招待メール、またはnull（未作成の場合）
 */
export async function getInvitation(groupId: string, eventId: string): Promise<Invitation | null> {
    await requireEventManager(groupId, eventId);
    const database = await getDatabase();
    const [mail] = await database
        .select({ title: eventMails.title, content: eventMails.content, custom: eventMails.custom })
        .from(eventMails)
        .where(eq(eventMails.eventId, eventId));
    if (!mail) return null;

    const custom = mail.custom as CustomMail | null;
    return {
        title: mail.title,
        content: mail.content ?? '',
        customJson: custom?.json ?? null,
        customHtml: typeof custom?.html === 'string' ? custom.html : '',
        isSent: await isInvitationSent(database, eventId),
    };
}


/**
 * 参加者一覧の共有が有効かどうかを取得する。
 *
 * @param groupId - グループID
 * @param eventId - イベントID
 * @returns 参加者一覧の共有が有効であれば true
 */
export async function getVisitorListSharing(groupId: string, eventId: string): Promise<boolean> {
    await requireEventManager(groupId, eventId);
    const database = await getDatabase();
    const [event] = await database
        .select({ allowVisitorListSharing: events.allowVisitorListSharing })
        .from(events)
        .where(eq(events.id, eventId));
    if (!event) throw new Error('Event not found');
    return event.allowVisitorListSharing;
}


/**
 * 招待メールを作成する。
 *
 * @param groupId - グループID
 * @param eventId - イベントID
 * @param input - 招待メールの内容
 */
export async function createInvitation(groupId: string, eventId: string, input: InvitationInput): Promise<ActionResult> {
    await requireEventManager(groupId, eventId);
    const database = await getDatabase();
    try {
        await database.insert(eventMails).values({
            eventId,
            title: input.title ?? '',
            content: input.content ?? '',
            custom: input.customJson ? toCustomJson(input.customJson, input.customHtml) : undefined,
        });
    } catch (e) {
        if (isPgError(e, PgErrorCode.UNIQUE_VIOLATION)) {
            return failure('招待メールはすでに作成されています');
        }
        throw e;
    }
    refresh();
    return success();
}


/**
 * 招待メールを更新する。送信済みの場合は更新できない。
 *
 * @param groupId - グループID
 * @param eventId - イベントID
 * @param input - 更新内容（`customJson` が null の場合はリッチメールを解除する）
 */
export async function updateInvitation(groupId: string, eventId: string, input: InvitationInput): Promise<ActionResult> {
    await requireEventManager(groupId, eventId);
    const database = await getDatabase();
    const result = await database.transaction(async (tx): Promise<ActionResult> => {
        if (await isInvitationSent(tx, eventId)) return failure('送信済みの招待メールは編集できません');
        const [existing] = await tx
            .select({ eventId: eventMails.eventId })
            .from(eventMails)
            .where(eq(eventMails.eventId, eventId));
        if (!existing) return failure('招待メールが見つかりません');

        const data: Partial<typeof eventMails.$inferInsert> = {};
        if (input.title) data.title = input.title;
        if (input.content) data.content = input.content;
        if (input.customJson !== undefined) {
            data.custom = input.customJson === null ? null : toCustomJson(input.customJson, input.customHtml);
        }
        await tx.update(eventMails).set(data).where(eq(eventMails.eventId, eventId));
        return success();
    });
    if (result.ok) refresh();
    return result;
}


/**
 * 招待メールを送信する。
 *
 * メールの送信はDBの更新の外で並列に行い、送信に成功した参加者のみを送信済みにする。
 *
 * @param groupId - グループID
 * @param eventId - イベントID
 * @param targetId - 送信先のユーザーID（省略した場合は全参加者）
 * @returns 送信結果の集計
 */
export async function sendInvitation(
    groupId: string,
    eventId: string,
    targetId?: string,
): Promise<ActionResult<SendSummary>> {
    await requireEventManager(groupId, eventId);
    const database = await getDatabase();

    const [mail] = await database.select().from(eventMails).where(eq(eventMails.eventId, eventId));
    if (!mail) return failure('招待メールが作成されていません');

    const attendees = await database
        .select({
            userId: attendances.userId,
            attendance: attendances.attendance,
            secret: attendances.secret,
            user: { email: users.email },
        })
        .from(attendances)
        .innerJoin(users, eq(users.id, attendances.userId))
        .where(and(eq(attendances.eventId, eventId), targetId ? eq(attendances.userId, targetId) : undefined));
    if (targetId && attendees.length === 0) return failure('参加者が見つかりません');

    const origin = process.env.NEXT_PUBLIC_APP_URL!;
    const customHtml = (mail.custom as CustomMail | null)?.html ?? null;
    // 参加者一覧を共有するイベントでは、その旨を招待メールに明記する
    const [sharing] = await database
        .select({ allowVisitorListSharing: events.allowVisitorListSharing })
        .from(events)
        .where(eq(events.id, eventId));
    const allowVisitorListSharing = Boolean(sharing?.allowVisitorListSharing);

    const jobs = attendees.map((attendee) => {
        const message: MailMessage = {
            to: attendee.user.email,
            subject: attendee.attendance === null ? mail.title : `【再送】${mail.title}`,
            ...buildInvitationMail({
                origin,
                groupId,
                eventId,
                token: attendee.secret,
                content: mail.content || '',
                customHtml,
                allowVisitorListSharing,
            }),
        };
        return { key: attendee.userId, message };
    });

    const opened = await openEventMailSender(database, eventId);
    if (!opened.ok) return opened;
    const sender = opened.data;
    const result = await sendMails(sender, jobs).finally(() => sender.close());

    // 送信に成功した宛先のみを送信済み（未回答）にする
    if (result.sent.length > 0) {
        await database.update(attendances)
            .set({ attendance: AttendanceType.UNANSWERED })
            .where(and(
                eq(attendances.eventId, eventId),
                inArray(attendances.userId, result.sent),
                isNull(attendances.attendance),
            ));
    }

    const undeliverable = await recordDeliveryResults(eventId, result);
    refresh();

    const errors = result.failed.map(({ error }) => error);
    const summary: SendSummary = {
        total: jobs.length,
        sent: result.sent.length,
        failed: result.failed.length,
        undeliverable,
        senderProblem: findSenderProblem(errors),
    };
    if (summary.total > 0 && summary.sent === 0) {
        return failure(describeSendFailure(errors, 'メールの送信に失敗しました'));
    }
    return success(summary);
}


/**
 * イベントのSMTP設定を取得する。パスワードは返さない。
 *
 * @param groupId - グループID
 * @param eventId - イベントID
 * @returns SMTP設定
 */
export async function getSmtpSetting(groupId: string, eventId: string): Promise<SmtpSetting> {
    await requireEventManager(groupId, eventId);
    const database = await getDatabase();
    const [setting] = await database
        .select({
            host: eventSmtpSettings.host,
            port: eventSmtpSettings.port,
            secure: eventSmtpSettings.secure,
            user: eventSmtpSettings.user,
            password: eventSmtpSettings.password,
            fromName: eventSmtpSettings.fromName,
            fromEmail: eventSmtpSettings.fromEmail,
            isEnabled: eventSmtpSettings.isEnabled,
        })
        .from(eventSmtpSettings)
        .where(eq(eventSmtpSettings.eventId, eventId));
    if (!setting) return { enabled: false, hasPassword: false };

    const { password, isEnabled, ...rest } = setting;
    return { enabled: isEnabled, ...rest, hasPassword: Boolean(password) };
}


/**
 * イベントの送信元を、独自のSMTPサーバーまたは既定のサーバーにする。
 *
 * 無効にした場合は既定のサーバーから送信する。保存済みのSMTP設定は、また使えるように残す。
 *
 * @param groupId - グループID
 * @param eventId - イベントID
 * @param input - SMTP設定（パスワード等を省略した場合は既存の値を用いる。接続先を変える場合、パスワードは省略できない。差出人は空文字列で消去する）
 */
export async function saveSmtpSetting(groupId: string, eventId: string, input: SmtpSettingInput): Promise<ActionResult> {
    await requireEventManager(groupId, eventId);
    const parsed = smtpSchema.safeParse(input);
    if (!parsed.success) return failure('送信元設定の入力内容が正しくありません');
    const payload = parsed.data;

    const database = await getDatabase();
    const result = await database.transaction(async (tx): Promise<ActionResult> => {
        if (!payload.enabled) {
            await tx.update(eventSmtpSettings)
                .set({ isEnabled: false })
                .where(eq(eventSmtpSettings.eventId, eventId));
            await tx.delete(eventGmailSettings).where(eq(eventGmailSettings.eventId, eventId));
            return success();
        }

        const [existing] = await tx.select().from(eventSmtpSettings).where(eq(eventSmtpSettings.eventId, eventId));

        const host = payload.host || existing?.host;
        const port = payload.port ?? existing?.port;
        const user = payload.user || existing?.user;
        const password = payload.password || existing?.password;
        const secure = payload.secure ?? existing?.secure ?? true;
        const fromName = payload.fromName === undefined ? existing?.fromName ?? null : (payload.fromName || null);
        const fromEmail = payload.fromEmail === undefined ? existing?.fromEmail ?? null : (payload.fromEmail || null);

        if (!host || !port || !user || !password) {
            return failure('ホスト、ポート、ユーザー名、パスワードは必須です');
        }
        // パスワードを知らない管理者が、接続先を変えて保存済みのパスワードを読み取れないようにする
        const isDestinationChanged = existing
            && (host !== existing.host || port !== existing.port || secure !== existing.secure);
        if (isDestinationChanged && !payload.password) {
            return failure('ホスト、ポート、TLSを変更する場合は、パスワードを入力し直してください');
        }

        await tx.insert(eventSmtpSettings)
            .values({ eventId, host, port, secure, user, password, fromName, fromEmail, isEnabled: true })
            .onConflictDoUpdate({
                target: eventSmtpSettings.eventId,
                set: { host, port, secure, user, password, fromName, fromEmail, isEnabled: true },
            }); // TODO: パスワードの暗号化
        // Gmailの設定が残っていると、そちらが優先される
        await tx.delete(eventGmailSettings).where(eq(eventGmailSettings.eventId, eventId));

        return success();
    });
    if (result.ok) refresh();
    return result;
}


/**
 * 保存したSMTP設定（パスワードを含む）を削除する。使用中だった場合は、既定のサーバーから送信する。
 *
 * @param groupId - グループID
 * @param eventId - イベントID
 */
export async function deleteSmtpSetting(groupId: string, eventId: string): Promise<ActionResult> {
    await requireEventManager(groupId, eventId);
    const database = await getDatabase();
    await database.delete(eventSmtpSettings).where(eq(eventSmtpSettings.eventId, eventId));
    refresh();
    return success();
}
