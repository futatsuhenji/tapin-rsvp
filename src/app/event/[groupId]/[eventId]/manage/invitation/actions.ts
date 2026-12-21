// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-FileCopyrightText: 2026 iise2xqyz <iise2xqyz@gmail.com>
// SPDX-License-Identifier: AGPL-3.0-only

'use server';

import { z } from 'zod';

import { Prisma } from '@/generated/prisma/client';
import { PrismaClientKnownRequestError, getPrismaClient } from '@/lib/prisma';
import { failure, requireEventManager, success } from '@/utils/action';
import { buildAttendanceLink } from '@/utils/attendance';
import { AttendanceType } from '@/generated/prisma/enums';
import { DefaultMailHtml } from '@/utils/defaultMailHtml';
import { getEventMailSender, textToHtml } from '@/utils/eventMail';
import { isInvitationSent } from '@/utils/invitation';
import { recordDeliveryResults, sendMails } from '@/utils/mailSender';
import { htmlToPlainText } from '@/utils/mailText';
import { getVisitorListSharingNotice } from '@/utils/visitorListSharing';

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
};

export type SmtpSetting = {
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
    fromEmail: z.email().optional(),
});


function appendTrackingPicture(html: string, logoUrl: string): string {
    const logo = `<img src="${logoUrl}" alt="Tap'n logo" style="display:block;margin:24px auto 0;width:160px;height:auto;" />`;
    return `${html}${logo}`;
}


function toCustomJson(customJson: JSONContent, customHtml?: string): Prisma.InputJsonValue {
    return { json: customJson, html: customHtml ?? null } as Prisma.InputJsonValue;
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
    const prisma = await getPrismaClient();
    const mail = await prisma.eventMail.findUnique({
        where: { eventId },
        select: { title: true, content: true, custom: true },
    });
    if (!mail) return null;

    const custom = mail.custom as CustomMail | null;
    return {
        title: mail.title,
        content: mail.content ?? '',
        customJson: custom?.json ?? null,
        customHtml: typeof custom?.html === 'string' ? custom.html : '',
        isSent: await isInvitationSent(prisma, eventId),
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
    const prisma = await getPrismaClient();
    const event = await prisma.event.findUniqueOrThrow({
        where: { id: eventId },
        select: { allowVisitorListSharing: true },
    });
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
    const prisma = await getPrismaClient();
    try {
        await prisma.eventMail.create({
            data: {
                eventId,
                title: input.title ?? '',
                content: input.content ?? '',
                custom: input.customJson ? toCustomJson(input.customJson, input.customHtml) : undefined,
            },
        });
    } catch (e) {
        if (e instanceof PrismaClientKnownRequestError && e.code === 'P2002') {
            return failure('招待メールはすでに作成されています');
        }
        throw e;
    }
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
    const prisma = await getPrismaClient();
    return await prisma.$transaction(async (tx) => {
        if (await isInvitationSent(tx, eventId)) return failure('送信済みの招待メールは編集できません');
        if (!(await tx.eventMail.findUnique({ where: { eventId }, select: { eventId: true } }))) {
            return failure('招待メールが見つかりません');
        }

        const data: Prisma.EventMailUpdateInput = {};
        if (input.title) data.title = input.title;
        if (input.content) data.content = input.content;
        if (input.customJson !== undefined) {
            data.custom = input.customJson === null ? Prisma.JsonNull : toCustomJson(input.customJson, input.customHtml);
        }
        await tx.eventMail.update({ where: { eventId }, data });
        return success();
    });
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
    const prisma = await getPrismaClient();

    const mail = await prisma.eventMail.findUnique({ where: { eventId } });
    if (!mail) return failure('招待メールが作成されていません');

    const attendees = await prisma.attendance.findMany({
        where: { eventId, ...(targetId ? { userId: targetId } : {}) },
        select: {
            userId: true,
            attendance: true,
            secret: true,
            user: { select: { email: true } },
        },
    });
    if (targetId && attendees.length === 0) return failure('参加者が見つかりません');

    const origin = process.env.NEXT_PUBLIC_APP_URL!;
    const customHtml = (mail.custom as CustomMail | null)?.html ?? null;
    // 参加者一覧を共有するイベントでは、その旨を招待メールに明記する
    const sharing = await prisma.event.findUnique({ where: { id: eventId }, select: { allowVisitorListSharing: true } });
    const sharingNotice = getVisitorListSharingNotice(Boolean(sharing?.allowVisitorListSharing));

    const jobs = attendees.map((attendee) => {
        const attendLink = buildAttendanceLink({ origin, groupId, eventId, token: attendee.secret, action: 'attend' });
        const absenceLink = buildAttendanceLink({ origin, groupId, eventId, token: attendee.secret, action: 'absence' });
        const trackingPixelUrl = `${origin}/api/events/${groupId}/${eventId}/open?token=${attendee.secret}`;

        const html = customHtml
            ? `
                <div style="font-size:14px;line-height:1.6;">
                    ${customHtml}
                    ${sharingNotice.html}
                    <div style="margin-top:16px;display:flex;gap:12px;align-items:center;">
                        <a href="${attendLink}" style="display:inline-block;padding:10px 16px;border-radius:8px;background:#2563eb;color:#fff;text-decoration:none;font-weight:600;">出席</a>
                        <a href="${absenceLink}" style="display:inline-block;padding:10px 16px;border-radius:8px;background:#dc2626;color:#fff;text-decoration:none;font-weight:600;">欠席</a>
                    </div>
                </div>
            `
            : DefaultMailHtml(`${textToHtml(mail.content || '')}${sharingNotice.html}`, attendLink, absenceLink);

        const body = customHtml ? htmlToPlainText(customHtml) : (mail.content || '');
        const text = `${body}${sharingNotice.text}\n\n出席: ${attendLink}\n欠席: ${absenceLink}`;

        const message: MailMessage = {
            to: attendee.user.email,
            subject: attendee.attendance === null ? mail.title : `【再送】${mail.title}`,
            html: `<!DOCTYPE html><html lang="ja"><body>${appendTrackingPicture(html, trackingPixelUrl)}</body></html>`,
            text,
        };
        return { key: attendee.userId, message };
    });

    const sender = await getEventMailSender(prisma, eventId);
    const result = await sendMails(sender, jobs).finally(() => sender.close());

    // 送信に成功した宛先のみを送信済み（未回答）にする
    if (result.sent.length > 0) {
        await prisma.attendance.updateMany({
            where: { eventId, userId: { in: result.sent }, attendance: null },
            data: { attendance: AttendanceType.UNANSWERED },
        });
    }

    const undeliverable = await recordDeliveryResults(eventId, result);

    const summary: SendSummary = {
        total: jobs.length,
        sent: result.sent.length,
        failed: result.failed.length,
        undeliverable,
    };
    if (summary.total > 0 && summary.sent === 0) return failure('メールの送信に失敗しました');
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
    const prisma = await getPrismaClient();
    const setting = await prisma.eventSmtpSetting.findUnique({
        where: { eventId },
        select: {
            host: true,
            port: true,
            secure: true,
            user: true,
            password: true,
            fromName: true,
            fromEmail: true,
        },
    });
    if (!setting) return { enabled: false, hasPassword: false };

    const { password, ...rest } = setting;
    return { enabled: true, ...rest, hasPassword: Boolean(password) };
}


/**
 * イベントのSMTP設定を保存する。無効にした場合は設定を削除する。
 *
 * @param groupId - グループID
 * @param eventId - イベントID
 * @param input - SMTP設定（パスワード等を省略した場合は既存の値を用いる）
 */
export async function saveSmtpSetting(groupId: string, eventId: string, input: SmtpSettingInput): Promise<ActionResult> {
    await requireEventManager(groupId, eventId);
    const parsed = smtpSchema.safeParse(input);
    if (!parsed.success) return failure('送信元設定の入力内容が正しくありません');
    const payload = parsed.data;

    const prisma = await getPrismaClient();
    return await prisma.$transaction(async (tx) => {
        if (!payload.enabled) {
            await tx.eventSmtpSetting.deleteMany({ where: { eventId } });
            return success();
        }

        const existing = await tx.eventSmtpSetting.findUnique({ where: { eventId } });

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

        await tx.eventSmtpSetting.upsert({
            where: { eventId },
            create: { eventId, host, port, secure, user, password, fromName, fromEmail },
            update: { host, port, secure, user, password, fromName, fromEmail },
        }); // TODO: パスワードの暗号化

        return success();
    });
}
