import SMTPPool from 'nodemailer/lib/smtp-pool';
import { createTransport } from 'nodemailer';

import { getEnvironmentValueOrThrow } from '@/utils/environ';

import type { Transporter } from 'nodemailer';


export type MailTransportConfig = {
    host: string;
    port: number;
    secure?: boolean;
    auth: {
        user: string;
        pass: string;
    };
};

/** SMTP接続の同時接続数（並列送信数の上限としても用いる） */
export const MAIL_MAX_CONNECTIONS = 5;

const globalForNodemailer = globalThis as unknown as { transporter?: Transporter };


async function getDefaultTransportConfig(): Promise<MailTransportConfig> {
    return {
        host: await getEnvironmentValueOrThrow('SMTP_HOST'),
        port: Number(await getEnvironmentValueOrThrow('SMTP_PORT')),
        secure: process.env.NODE_ENV === 'production',
        auth: {
            user: await getEnvironmentValueOrThrow('SMTP_USER'),
            pass: await getEnvironmentValueOrThrow('SMTP_PASSWORD'),
        },
    };
}

/**
 * トランスポートの設定を生成する。
 *
 * メールごとにSMTP接続（TLSハンドシェイクを含む）をやり直さないよう、接続をプールして再利用する。
 *
 * @param config - SMTP接続設定
 * @returns トランスポートの設定
 */
function toTransportOptions(config: MailTransportConfig): SMTPPool.Options {
    return {
        ...config,
        secure: config.secure ?? true,
        pool: true,
        maxConnections: MAIL_MAX_CONNECTIONS,
        maxMessages: 100,
    } satisfies SMTPPool.Options;
}

/**
 * メール送信用のトランスポートを取得する。
 *
 * 設定を省略した場合は既定のSMTPサーバーへの共有トランスポートを返す。
 * 設定を指定した場合は新しいトランスポートを生成するため、使用後に `close()` で接続を閉じること。
 *
 * @param config - SMTP接続設定
 * @returns トランスポート
 */
export async function getMailTransporter(config?: MailTransportConfig): Promise<Transporter> {
    if (!config) {
        if (!globalForNodemailer.transporter) {
            const transporter = createTransport(toTransportOptions(await getDefaultTransportConfig())); // eslint-disable-line sonarjs/no-clear-text-protocols
            globalForNodemailer.transporter = transporter;
        }

        return globalForNodemailer.transporter;
    }

    return createTransport(toTransportOptions(config)); // eslint-disable-line sonarjs/no-clear-text-protocols
}

export async function getDefaultMailFrom(): Promise<string> {
    const user = await getEnvironmentValueOrThrow('SMTP_USER');
    return `Tap'n出欠 <${user}>`;
}
