// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import 'server-only';

import { sendPendingForwards } from '@/utils/directMailForward';
import { loadInboundMailConfig } from '@/utils/inboundMail';
import { receiveMails } from '@/utils/inboundMailReceiver';


/** 新しいメールを確認する間隔（ミリ秒） */
const RECEIVE_INTERVAL_MS = 1000 * 60;

/** 転送するメールを確認する間隔（ミリ秒） */
const FORWARD_INTERVAL_MS = 1000 * 15;

/** 失敗が続いたときの間隔の上限（ミリ秒） */
const MAX_INTERVAL_MS = 1000 * 60 * 30;

const globalForInboundMail = globalThis as unknown as { stopInboundMail?: () => void };


/** エラーから、認証情報やメールの内容を含まない範囲の情報を取り出す */
function describeError(error: unknown): string {
    const { code, message, responseText, cause } = (error ?? {}) as Record<string, unknown>;
    const { message: causeMessage } = (cause ?? {}) as Record<string, unknown>;
    return [code, String(message).split('\n', 1)[0], responseText, causeMessage].filter(Boolean).join(' / ');
}


/**
 * 処理を繰り返し実行する。失敗した場合は、次に実行するまでの間隔を少しずつ延ばす。
 *
 * 前回の処理が終わってから次を予約するため、1つのプロセスの中で処理が重なることはない。
 *
 * @param name - ログに出力する処理の名前
 * @param intervalMs - 実行する間隔（ミリ秒）
 * @param task - 実行する処理
 * @returns 繰り返しを止める関数
 */
function repeat(name: string, intervalMs: number, task: () => Promise<void>): () => void {
    let timer: NodeJS.Timeout | undefined;
    let isStopped = false;
    let failures = 0;

    const run = async () => {
        try {
            await task();
            if (failures > 0) console.log(`${name} has recovered.`);
            failures = 0;
        } catch (e) {
            failures += 1;
            console.error(`${name} failed (${failures} time(s) in a row): ${describeError(e)}`);
        }
        if (isStopped) return;
        timer = setTimeout(() => void run(), Math.min(intervalMs * 2 ** failures, MAX_INTERVAL_MS));
    };
    void run();

    return () => {
        isStopped = true;
        clearTimeout(timer);
    };
}


/**
 * 参加者からのメールの受信と転送を、定期的に実行し始める。受信機能が未設定の場合は何もしない。
 */
export async function startInboundMailScheduler(): Promise<void> {
    // 開発環境での再読み込み時に、重複して実行しないようにする
    globalForInboundMail.stopInboundMail?.();
    globalForInboundMail.stopInboundMail = undefined;

    try {
        const config = await loadInboundMailConfig();
        if (!config) return;
        const stops = [
            repeat('Receiving inbound mails', RECEIVE_INTERVAL_MS, () => receiveMails(config)),
            repeat('Forwarding inbound mails', FORWARD_INTERVAL_MS, () => sendPendingForwards()),
        ];
        globalForInboundMail.stopInboundMail = () => {
            for (const stop of stops) stop();
        };
    } catch (e) {
        // 設定に誤りがあっても、受信以外の機能は利用できるようにする
        console.error(`Inbound mail is disabled: ${describeError(e)}`);
    }
}
