// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import 'server-only';

import { and, eq, inArray, isNotNull } from 'drizzle-orm';

import { attendances } from '@/db/schema';
import { getDatabase } from '@/lib/database';
import { MAIL_MAX_CONNECTIONS } from '@/lib/nodemailer';
import { MailSenderUnavailableError } from '@/utils/mailSenderError';

import type { MailSender } from '@/utils/eventMail';


/** 送信するメール */
export type MailMessage = {
    to: string;
    /** 返信先（省略した場合は送信元に返信される） */
    replyTo?: string;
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


/** 不達として記録するエラーメッセージの最大長 */
const MAX_DELIVERY_ERROR_LENGTH = 500;


/**
 * 送信エラーが、送信先サーバーによる恒久的な拒否（宛先不明など）によるものかを判定する。
 *
 * SMTPの応答コードが5xxの場合を恒久的なエラーとする。4xx（一時的なエラー）や接続エラーなど、
 * 宛先に起因しないエラーは不達として扱わない。
 *
 * @param error - 送信時に発生したエラー
 * @returns 恒久的なエラーであれば true
 */
export function isPermanentDeliveryFailure(error: unknown): boolean {
    const responseCode = (error as { responseCode?: unknown } | null)?.responseCode;
    return typeof responseCode === 'number' && responseCode >= 500 && responseCode < 600;
}


/**
 * 送信エラーを、利用者に表示するためのメッセージに変換する。
 *
 * @param error - 送信時に発生したエラー
 * @returns 送信先サーバーの応答（なければエラーメッセージ）
 */
export function describeDeliveryError(error: unknown): string {
    const { response, message } = (error ?? {}) as { response?: unknown; message?: unknown };
    const text = typeof response === 'string' && response ? response : String(message ?? error);
    return text.slice(0, MAX_DELIVERY_ERROR_LENGTH);
}


/**
 * 送信エラーのうち、イベントの送信元に原因があるものを探す。
 *
 * @param errors - 送信時に発生したエラー
 * @returns 利用者に表示する原因と対処（送信元に原因がない場合は `null`）
 */
export function findSenderProblem(errors: unknown[]): string | null {
    return errors.find((error) => error instanceof MailSenderUnavailableError)?.message ?? null;
}


/**
 * 送信に失敗したことを、利用者に表示するためのメッセージに変換する。
 *
 * @param errors - 送信時に発生したエラー
 * @param fallback - 送信元に原因がない場合に表示するメッセージ
 * @returns 送信元に原因がある場合はその原因、それ以外は `fallback`
 */
export function describeSendFailure(errors: unknown[], fallback: string): string {
    return findSenderProblem(errors) ?? fallback;
}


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


/**
 * 参加者ごとのメール送信結果を記録する。
 *
 * 恒久的なエラーで送信できなかった参加者を不達として記録し、送信に成功した参加者の不達記録は解除する。
 *
 * @param eventId - イベントID
 * @param result - ユーザーIDをキーとする送信結果
 * @returns 不達となった参加者の数
 */
export async function recordDeliveryResults(eventId: string, result: SendMailsResult<string>): Promise<number> {
    const database = await getDatabase();
    const permanentFailures = result.failed.filter(({ error }) => isPermanentDeliveryFailure(error));
    const failedAt = new Date();
    await database.transaction(async (tx) => {
        if (result.sent.length > 0) {
            await tx.update(attendances)
                .set({ deliveryFailedAt: null, deliveryError: null })
                .where(and(
                    eq(attendances.eventId, eventId),
                    inArray(attendances.userId, result.sent),
                    isNotNull(attendances.deliveryFailedAt),
                ));
        }
        for (const { key, error } of permanentFailures) {
            await tx.update(attendances)
                .set({ deliveryFailedAt: failedAt, deliveryError: describeDeliveryError(error) })
                .where(and(eq(attendances.eventId, eventId), eq(attendances.userId, key)));
        }
    });
    return permanentFailures.length;
}
