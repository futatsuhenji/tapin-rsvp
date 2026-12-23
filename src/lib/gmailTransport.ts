// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import 'server-only';

import { setTimeout as sleep } from 'node:timers/promises';

import { createTransport } from 'nodemailer';
import { z } from 'zod';

import { fetchWithRetry, getGoogleEndpoints } from '@/lib/google';
import { MailSenderUnavailableError } from '@/utils/mailSenderError';

import type { MailMessage, SentMessageInfo, Transport, TransportCallback, Transporter } from 'nodemailer';


const SEND_TIMEOUT_MILLISECONDS = 30_000;

/**
 * 1つのGoogleアカウントから、1分間に送信するメールの数。
 *
 * Gmail APIの上限（1ユーザーにつき毎分6000ユニット、1通100ユニット）を超えないようにする。
 * https://developers.google.com/workspace/gmail/api/reference/quota
 */
const SENDS_PER_WINDOW = 55;
const SEND_WINDOW_MILLISECONDS = 60_000;

/** 宛先のアドレスが正しくないときの、SMTPの応答コード */
const SMTP_INVALID_MAILBOX = 553;

/** 間隔をあければ成功する可能性がある、403の理由 */
const RETRYABLE_FORBIDDEN_REASONS = new Set(['rateLimitExceeded', 'userRateLimitExceeded']);

const globalForGmail = globalThis as unknown as { gmailSendTimes?: Map<string, number[]> };


/** Gmail APIが返したエラー（トークンなどの秘密情報は含めない） */
class GmailSendError extends Error {
    override name = 'GmailSendError';

    /**
     * SMTPの応答コード。宛先に原因がある場合だけ設定し、不達の判定（`isPermanentDeliveryFailure`）に使用する。
     * HTTPステータスコードの5xxはGmailの一時的なエラーであり、不達ではないため設定しない。
     */
    readonly responseCode?: number;

    constructor(message: string, readonly status: number, readonly reason: string) {
        super(`Gmail: ${message}`);
        if (status === 400 && message.startsWith('Invalid To header')) this.responseCode = SMTP_INVALID_MAILBOX;
    }
}


/**
 * 送信数の上限に収まるよう、送信してよい時刻まで待つ。
 *
 * @param accountId - GoogleアカウントのID
 */
async function waitForSendSlot(accountId: string): Promise<void> {
    globalForGmail.gmailSendTimes ??= new Map();
    const now = Date.now();
    const times = (globalForGmail.gmailSendTimes.get(accountId) ?? [])
        .filter((time) => time > now - SEND_WINDOW_MILLISECONDS);
    const blockingTime = times.at(-SENDS_PER_WINDOW);
    const slot = Math.max(
        now,
        times.at(-1) ?? 0,
        blockingTime === undefined ? 0 : blockingTime + SEND_WINDOW_MILLISECONDS,
    );
    globalForGmail.gmailSendTimes.set(accountId, [...times, slot]);
    if (slot > now) await sleep(slot - now);
}


async function readGmailError(response: Response): Promise<{ message: string; reason: string }> {
    const parsed = z.object({
        error: z.object({
            message: z.string(),
            errors: z.array(z.object({ reason: z.string() })).optional(),
            status: z.string().optional(),
        }),
    }).safeParse(await response.clone().json().catch(() => null));
    if (!parsed.success) return { message: `HTTP ${response.status}`, reason: 'unknown' };
    const { message, errors, status } = parsed.data.error;
    return { message, reason: errors?.[0]?.reason ?? status ?? 'unknown' };
}


async function isRetryable(response: Response): Promise<boolean> {
    if (response.status === 429 || response.status >= 500) return true;
    if (response.status !== 403) return false;
    const { reason } = await readGmailError(response);
    return RETRYABLE_FORBIDDEN_REASONS.has(reason);
}


/**
 * 送信のエラーが、宛先ではなく送信元のGmailに原因があるものであれば、利用者に表示するエラーへ変換する。
 *
 * @param status - HTTPステータスコード
 * @param reason - Gmail APIが返したエラーの理由
 * @returns 送信元のエラー（送信元に原因がない場合は `null`）
 */
function toSenderError(status: number, reason: string): MailSenderUnavailableError | null {
    if (status === 401) {
        return new MailSenderUnavailableError('Gmailの認証に失敗しました。Gmailを連携し直してください');
    }
    if (status === 429 || (status === 403 && RETRYABLE_FORBIDDEN_REASONS.has(reason))) {
        return new MailSenderUnavailableError('Gmailの送信数の上限に達しました。時間をおいて送信してください');
    }
    if (status === 403 && reason === 'domainPolicy') {
        return new MailSenderUnavailableError('連携したGmailの組織が、このアプリの利用を許可していません');
    }
    if (status === 403 || (status === 400 && reason === 'failedPrecondition')) {
        return new MailSenderUnavailableError('連携したGmailからメールを送信できません。Gmailの状態を確認してください');
    }
    return null;
}


/** Gmailでの送信に使用する認証情報 */
export type GmailCredential = {
    /** GoogleアカウントのID */
    accountId: string;
    accessToken: string;
    /** アクセストークンを取得し直す。連携が失効している場合は `MailSenderUnavailableError` を投げる */
    refreshAccessToken: () => Promise<string>;
};


/** Gmail APIの `messages.send` でメールを送信する、Nodemailerのトランスポート */
class GmailTransport implements Transport {
    readonly name = 'Gmail';
    readonly version = '1.0.0';

    private accessToken: string;
    private refreshing: Promise<string> | null = null;
    /** 送信元に原因があるエラー。以降のメールも必ず失敗するため、送信せずに同じエラーを返す */
    private senderError: MailSenderUnavailableError | null = null;

    constructor(private readonly credential: GmailCredential) {
        this.accessToken = credential.accessToken;
    }

    send(mail: MailMessage<SentMessageInfo>, callback: TransportCallback<SentMessageInfo>): void {
        this.deliver(mail).then(
            (info) => callback(null, info),
            (e: Error) => callback(e),
        );
    }

    private async deliver(mail: MailMessage<SentMessageInfo>): Promise<SentMessageInfo> {
        // Gmailは宛先をヘッダーから読み取るため、Bccも残す（送信時にGmailが取り除く）
        mail.message.keepBcc = true;
        const envelope = mail.message.getEnvelope();
        const mime = await mail.message.build();
        const body = JSON.stringify({ raw: mime.toString('base64url') });

        const token = this.accessToken;
        let response = await this.request(body, token);
        if (response.status === 401) {
            response = await this.request(body, await this.renewAccessToken(token));
        }
        if (!response.ok) {
            const { message, reason } = await readGmailError(response);
            const senderError = toSenderError(response.status, reason);
            if (senderError) {
                console.error(`Gmail sender is unavailable: ${reason} (HTTP ${response.status})`);
                this.senderError = senderError;
                throw senderError;
            }
            throw new GmailSendError(message, response.status, reason);
        }
        return { messageId: mail.message.messageId(), envelope };
    }

    private request(body: string, accessToken: string): Promise<Response> {
        return fetchWithRetry(async () => {
            await waitForSendSlot(this.credential.accountId);
            if (this.senderError) throw this.senderError;
            return fetch(getGoogleEndpoints().gmailSend, {
                method: 'POST',
                headers: { 'Authorization': `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
                body,
                cache: 'no-store',
                redirect: 'error',
                signal: AbortSignal.timeout(SEND_TIMEOUT_MILLISECONDS),
            });
        }, isRetryable);
    }

    /**
     * アクセストークンを取得し直す。並列に送信中のメールが同時に失敗しても、取得は1度だけ行う。
     *
     * @param rejectedToken - 拒否されたアクセストークン
     * @returns 新しいアクセストークン
     */
    private async renewAccessToken(rejectedToken: string): Promise<string> {
        if (this.accessToken !== rejectedToken) return this.accessToken;
        this.refreshing ??= this.credential.refreshAccessToken().finally(() => {
            this.refreshing = null;
        });
        try {
            this.accessToken = await this.refreshing;
            return this.accessToken;
        } catch (e) {
            if (e instanceof MailSenderUnavailableError) this.senderError = e;
            throw e;
        }
    }
}


/**
 * Gmailでメールを送信するトランスポートを生成する。
 *
 * @param credential - 認証情報
 * @returns トランスポート
 */
export function createGmailTransporter(credential: GmailCredential): Transporter {
    return createTransport(new GmailTransport(credential)); // eslint-disable-line sonarjs/no-clear-text-protocols
}
