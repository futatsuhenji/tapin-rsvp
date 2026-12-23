// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import 'server-only';

import { ImapFlow } from 'imapflow';


/**
 * IMAPサーバーとの通信の暗号化。
 *
 * - `implicit`: 接続の最初からTLSを使用する
 * - `starttls`: 接続後にTLSへ切り替える（切り替えられなければ接続しない）
 * - `none`: 暗号化しない（同じホスト内のサーバーなど、通信が外部に出ない場合のみ）
 */
export type ImapSecurity = 'implicit' | 'starttls' | 'none';

export type ImapConfig = {
    host: string;
    port: number;
    security: ImapSecurity;
    user: string;
    password: string;
};

const CONNECTION_TIMEOUT_MS = 1000 * 20;
const SOCKET_TIMEOUT_MS = 1000 * 60;


/**
 * IMAPサーバーに接続して処理を行い、終わったら切断する。
 *
 * @param config - 接続設定
 * @param task - 接続中に行う処理
 * @returns 処理の戻り値
 */
export async function withImapClient<T>(config: ImapConfig, task: (client: ImapFlow) => Promise<T>): Promise<T> {
    const client = new ImapFlow({
        host: config.host,
        port: config.port,
        secure: config.security === 'implicit',
        doSTARTTLS: config.security === 'starttls',
        auth: { user: config.user, pass: config.password },
        connectionTimeout: CONNECTION_TIMEOUT_MS,
        greetingTimeout: CONNECTION_TIMEOUT_MS,
        socketTimeout: SOCKET_TIMEOUT_MS,
        disableAutoIdle: true,
        logger: false, // メールの内容や認証情報をログに出さない
    });
    // 処理の合間に接続が切れたときのエラーで、アプリ全体が停止しないようにする（実行中の処理には別途エラーが返る）
    client.on('error', () => {});
    try {
        await client.connect();
        const result = await task(client);
        await client.logout().catch(() => {});
        return result;
    } finally {
        client.close();
    }
}
