// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

// クライアントコンポーネントからも参照できるよう、サーバー専用の処理に依存しない形で定義する。


/** Gmail連携の結果を、戻り先のページへ伝えるクエリパラメーターの名前 */
export const GMAIL_CONNECT_RESULT_PARAM = 'gmail';

/** Gmail連携の結果と、利用者に表示するメッセージ */
export const GMAIL_CONNECT_MESSAGES = {
    connected: 'Gmailを連携しました',
    unavailable: 'このサーバーではGmail連携を利用できません',
    cancelled: 'Gmailの連携をキャンセルしました',
    expired: '連携の有効期限が切れました。もう一度お試しください',
    scopeMissing: 'メールの送信が許可されていません。Googleの画面で、メールの送信にチェックを入れてください',
    failed: 'Gmailを連携できませんでした。もう一度お試しください',
} as const;

/** Gmail連携の結果 */
export type GmailConnectResult = keyof typeof GMAIL_CONNECT_MESSAGES;


/**
 * クエリパラメーターの値を、Gmail連携の結果として読み取る。
 *
 * @param value - クエリパラメーターの値
 * @returns Gmail連携の結果（該当しない値の場合は `null`）
 */
export function parseGmailConnectResult(value: string | string[] | null | undefined): GmailConnectResult | null {
    return typeof value === 'string' && Object.hasOwn(GMAIL_CONNECT_MESSAGES, value)
        ? value as GmailConnectResult
        : null;
}


/**
 * Gmailの連携を始めるURLを生成する。外部サイトへ移動するため、`Link` ではなく `a` 要素で使用する。
 *
 * @param redirectPath - 連携後に戻るサイト内のパス
 * @returns 連携を始めるURL
 */
export function buildGmailConnectUrl(redirectPath: string): string {
    return `/api/auth/google/start?redirectUrl=${encodeURIComponent(redirectPath)}`;
}


/**
 * 戻り先のパスに、Gmail連携の結果を付ける。
 *
 * @param redirectPath - 戻り先のパス（検証済みのサイト内のパス）
 * @param result - Gmail連携の結果
 * @returns 結果を付けたパス
 */
export function buildGmailResultPath(redirectPath: string, result: GmailConnectResult): string {
    const url = new URL(redirectPath, 'http://localhost');
    url.searchParams.set(GMAIL_CONNECT_RESULT_PARAM, result);
    return `${url.pathname}${url.search}${url.hash}`;
}
