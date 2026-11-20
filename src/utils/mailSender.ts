// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import 'server-only';

import { MAIL_MAX_CONNECTIONS } from '@/lib/nodemailer';

import type { MailSender } from '@/utils/eventMail';


/** 送信するメール */
export type MailMessage = {
    to: string;
    subject: string;
    html?: string;
    text?: string;
};

/** 一括送信の結果 */
export type SendMailsResult<K> = {
    /** 送信に成功したメールのキー */
    sent: K[];
    /** 送信に失敗したメールのキーとエラー */
    failed: Array<{ key: K; error: unknown }>;
};


/**
 * 複数のメールを並列に送信する。
 *
 * 1通の送信失敗が他の送信に影響しないよう、成否はメールごとに返す。
 * 長時間のDBトランザクションを避けるため、トランザクションの外で呼び出すこと。
 *
 * @param sender - メールの送信元
 * @param jobs - 送信するメールと、結果を識別するためのキーの組
 * @param concurrency - 同時に送信するメールの数
 * @returns 送信結果
 */
export async function sendMails<K>(
    sender: MailSender,
    jobs: Array<{ key: K; message: MailMessage }>,
    concurrency = MAIL_MAX_CONNECTIONS,
): Promise<SendMailsResult<K>> {
    const result: SendMailsResult<K> = { sent: [], failed: [] };
    let nextIndex = 0;

    const worker = async () => {
        while (nextIndex < jobs.length) {
            const job = jobs[nextIndex];
            nextIndex += 1;
            try {
                await sender.transporter.sendMail({ from: sender.from, ...job.message });
                result.sent.push(job.key);
            } catch (e) {
                console.error(`Failed to send mail to ${job.message.to}:`, e);
                result.failed.push({ key: job.key, error: e });
            }
        }
    };

    await Promise.all(Array.from({ length: Math.min(concurrency, jobs.length) }, () => worker()));
    return result;
}
