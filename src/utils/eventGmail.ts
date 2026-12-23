// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import 'server-only';

import { eq } from 'drizzle-orm';

import { eventGmailSettings, gmailConnections, users } from '@/db/schema';
import { createGmailTransporter } from '@/lib/gmailTransport';
import { GMAIL_INVALIDATED_MESSAGE, getGmailAccessToken, isGmailEnabled } from '@/utils/gmailConnection';
import { MailSenderUnavailableError } from '@/utils/mailSenderError';
import { hasEventManagementPermission } from '@/utils/permission';

import type { Transporter } from 'nodemailer';
import type { DatabaseOrTransaction } from '@/lib/database';


/**
 * イベントの送信元に設定されたGmailを取得する。
 *
 * @param database - データベースクライアントまたはトランザクション
 * @param eventId - イベントID
 * @returns 送信元の設定と、その連携（Gmailを送信元にしていない場合は `null`）
 */
async function findEventGmail(database: DatabaseOrTransaction, eventId: string) {
    const [setting] = await database
        .select({
            userId: eventGmailSettings.userId,
            googleAccountId: eventGmailSettings.googleAccountId,
            fromName: eventGmailSettings.fromName,
            userName: users.name,
            connection: gmailConnections,
        })
        .from(eventGmailSettings)
        .innerJoin(users, eq(users.id, eventGmailSettings.userId))
        .leftJoin(gmailConnections, eq(gmailConnections.userId, eventGmailSettings.userId))
        .where(eq(eventGmailSettings.eventId, eventId));
    return setting ?? null;
}


/**
 * 送信元に設定されたGmailを使用できるかを確認する。
 *
 * @param eventId - イベントID
 * @param setting - 送信元の設定と、その連携
 * @returns 使用できる連携、または使用できない理由
 */
async function checkEventGmail(
    eventId: string,
    setting: NonNullable<Awaited<ReturnType<typeof findEventGmail>>>,
): Promise<{ connection: typeof gmailConnections.$inferSelect } | { problem: string }> {
    const { connection } = setting;
    if (!(await isGmailEnabled())) {
        return { problem: 'このサーバーではGmail連携を利用できません。送信元を変更してください' };
    }
    if (!(await hasEventManagementPermission(setting.userId, eventId))) {
        return { problem: '送信元のGmailを連携した人が、このイベントの管理者ではなくなりました。送信元を変更してください' };
    }
    if (!connection) {
        return { problem: '送信元のGmailの連携が解除されています。Gmailを連携し直すか、送信元を変更してください' };
    }
    if (connection.googleAccountId !== setting.googleAccountId) {
        return { problem: '送信元に設定した後で、連携先が別のGmailに変わりました。送信元を設定し直してください' };
    }
    if (connection.invalidatedAt) return { problem: GMAIL_INVALIDATED_MESSAGE };
    return { connection };
}


/** 画面に表示する、イベントの送信元のGmail */
export type EventGmailSetting = {
    /** 送信元のアドレス（連携が解除された場合などは `null`） */
    email: string | null;
    fromName: string | null;
    /** Gmailを連携した管理者 */
    connectedBy: { id: string; name: string };
    /** 送信できない理由（送信できる場合は `null`） */
    problem: string | null;
};


/**
 * イベントの送信元のGmailについて、画面に表示する情報を取得する。
 *
 * @param database - データベースクライアントまたはトランザクション
 * @param eventId - イベントID
 * @returns 送信元のGmail（Gmailを送信元にしていない場合は `null`）
 */
export async function getEventGmailSetting(
    database: DatabaseOrTransaction,
    eventId: string,
): Promise<EventGmailSetting | null> {
    const setting = await findEventGmail(database, eventId);
    if (!setting) return null;
    const checked = await checkEventGmail(eventId, setting);
    return {
        email: 'connection' in checked ? checked.connection.email : null,
        fromName: setting.fromName,
        connectedBy: { id: setting.userId, name: setting.userName },
        problem: 'problem' in checked ? checked.problem : null,
    };
}


/**
 * イベントの送信元に設定されたGmailで、メールを送信する手段を取得する。
 *
 * 連携の失効を送信前に検出するため、ここでアクセストークンを取得する。
 *
 * @param database - データベースクライアントまたはトランザクション
 * @param eventId - イベントID
 * @returns トランスポートと送信元（Gmailを送信元にしていない場合は `null`）
 * @throws 設定されたGmailを使用できない場合は `MailSenderUnavailableError` を投げる
 */
export async function getEventGmailTransport(
    database: DatabaseOrTransaction,
    eventId: string,
): Promise<{ transporter: Transporter; fromName: string | null; fromEmail: string } | null> {
    const setting = await findEventGmail(database, eventId);
    if (!setting) return null;
    const checked = await checkEventGmail(eventId, setting);
    if ('problem' in checked) throw new MailSenderUnavailableError(checked.problem);

    const { userId, email, googleAccountId, refreshToken } = checked.connection;
    const refreshAccessToken = () => getGmailAccessToken(userId, refreshToken);
    return {
        transporter: createGmailTransporter({
            accountId: googleAccountId,
            accessToken: await refreshAccessToken(),
            refreshAccessToken,
        }),
        fromName: setting.fromName,
        fromEmail: email,
    };
}
