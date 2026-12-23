// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import 'server-only';

import { and, eq } from 'drizzle-orm';

import { eventSmtpSettings } from '@/db/schema';
import { getDefaultMailFrom, getMailTransporter } from '@/lib/nodemailer';
import { failure, success } from '@/utils/action';
import { getEventGmailTransport } from '@/utils/eventGmail';
import { MailSenderUnavailableError } from '@/utils/mailSenderError';

import type { Transporter } from 'nodemailer';
import type { DatabaseOrTransaction } from '@/lib/database';
import type { ActionResult } from '@/utils/action';


/** メールの送信元（トランスポートとFromアドレス） */
export type MailSender = {
    transporter: Transporter;
    from: string;
    /** 送信完了後に呼び出し、イベント独自のSMTPサーバーへの接続を閉じる */
    close: () => void;
};


function buildFrom(name: string | null, email: string): string {
    // 名前に含まれる `,` や `<` を、アドレスの区切りとして扱わせない
    const quotedName = (name?.trim() || 'Tap\'n出欠').replaceAll(/["\\]/g, String.raw`\$&`);
    return `"${quotedName}" <${email}>`;
}


/**
 * イベントの送信元の設定に応じたメール送信手段と送信元アドレスを取得する。
 * Gmail、イベント独自のSMTPサーバー、既定のSMTPサーバーの順に、設定されているものを用いる。
 * イベント独自のSMTP設定を用いる場合は、使用後に `close()` で接続を閉じること。
 *
 * @param database - データベースクライアントまたはトランザクション
 * @param eventId - イベントID
 * @returns メール送信手段と送信元アドレス
 * @throws 設定されたGmailを使用できない場合は `MailSenderUnavailableError` を投げる（別の送信元には切り替えない）
 */
export async function getEventMailSender(
    database: DatabaseOrTransaction,
    eventId: string,
): Promise<MailSender> {
    const gmail = await getEventGmailTransport(database, eventId);
    if (gmail) {
        return {
            transporter: gmail.transporter,
            from: buildFrom(gmail.fromName, gmail.fromEmail),
            close: () => gmail.transporter.close(),
        };
    }

    const [smtpSetting] = await database
        .select({
            host: eventSmtpSettings.host,
            port: eventSmtpSettings.port,
            secure: eventSmtpSettings.secure,
            user: eventSmtpSettings.user,
            password: eventSmtpSettings.password,
            fromName: eventSmtpSettings.fromName,
            fromEmail: eventSmtpSettings.fromEmail,
        })
        .from(eventSmtpSettings)
        .where(and(eq(eventSmtpSettings.eventId, eventId), eq(eventSmtpSettings.isEnabled, true)));

    if (!smtpSetting) {
        return {
            transporter: await getMailTransporter(),
            from: await getDefaultMailFrom(),
            close: () => {}, // 既定のトランスポートは共有しているため閉じない
        };
    }

    const transporter = await getMailTransporter({
        host: smtpSetting.host,
        port: smtpSetting.port,
        secure: smtpSetting.secure,
        auth: { user: smtpSetting.user, pass: smtpSetting.password },
    });
    return {
        transporter,
        from: buildFrom(smtpSetting.fromName, smtpSetting.fromEmail?.trim() || smtpSetting.user),
        close: () => transporter.close(),
    };
}


/**
 * イベントのメール送信手段を取得する。送信元の設定に問題がある場合は、その原因を失敗結果として返す。
 *
 * Server Actionから呼び出すときに使用する。
 *
 * @param database - データベースクライアントまたはトランザクション
 * @param eventId - イベントID
 * @returns メール送信手段、または失敗結果
 */
export async function openEventMailSender(
    database: DatabaseOrTransaction,
    eventId: string,
): Promise<ActionResult<MailSender>> {
    try {
        return success(await getEventMailSender(database, eventId));
    } catch (e) {
        if (e instanceof MailSenderUnavailableError) return failure(e.message);
        throw e;
    }
}
