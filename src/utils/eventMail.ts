// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import 'server-only';

import { eq } from 'drizzle-orm';

import { eventSmtpSettings } from '@/db/schema';
import { getDefaultMailFrom, getMailTransporter } from '@/lib/nodemailer';

import type { Transporter } from 'nodemailer';
import type { DatabaseOrTransaction } from '@/lib/database';


/** メールの送信元（トランスポートとFromアドレス） */
export type MailSender = {
    transporter: Transporter;
    from: string;
    /** 送信完了後に呼び出し、イベント独自のSMTPサーバーへの接続を閉じる */
    close: () => void;
};


/**
 * イベントのSMTP設定に応じたメール送信手段と送信元アドレスを取得する。
 * SMTP設定がない場合は既定の設定を用いる。
 * イベント独自のSMTP設定を用いる場合は、使用後に `close()` で接続を閉じること。
 *
 * @param database - データベースクライアントまたはトランザクション
 * @param eventId - イベントID
 * @returns メール送信手段と送信元アドレス
 */
export async function getEventMailSender(
    database: DatabaseOrTransaction,
    eventId: string,
): Promise<MailSender> {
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
        .where(eq(eventSmtpSettings.eventId, eventId));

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
        from: `${smtpSetting.fromName?.trim() || 'Tap\'n出欠'} <${smtpSetting.fromEmail?.trim() || smtpSetting.user}>`,
        close: () => transporter.close(),
    };
}


/**
 * HTMLの特殊文字をエスケープする。
 *
 * @param text - エスケープする文字列
 * @returns エスケープ済みの文字列
 */
export function escapeHtml(text: string): string {
    return text
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll('\'', '&#39;');
}


/**
 * プレーンテキストを行ごとの段落からなるHTMLに変換する。
 *
 * @param text - プレーンテキスト
 * @param marginBottom - 段落の下余白（px）
 * @returns HTML
 */
export function textToHtml(text: string, marginBottom = 8): string {
    return (text || '')
        .split('\n')
        .map((line) => `<p style="margin: 0 0 ${marginBottom}px;">${escapeHtml(line)}</p>`)
        .join('');
}
