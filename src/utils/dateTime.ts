// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

/** 表示・入力に用いるタイムゾーン（サーバーとブラウザのどちらで描画しても同じ表記になるよう固定する） */
export const TIME_ZONE = 'Asia/Tokyo';

/** `TIME_ZONE` のUTCからの時差（日本標準時には夏時間がないため固定値とする） */
const UTC_OFFSET = '+09:00';
const UTC_OFFSET_MS = 1000 * 60 * 60 * 9;

const DATE_TIME_OPTIONS: Intl.DateTimeFormatOptions = {
    timeZone: TIME_ZONE,
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
};

/**
 * 画面に表示する日時の文字列を生成する。
 *
 * @param value - 日時（ISO 8601形式）
 * @param fallback - 日時がない場合の表記
 * @param options - 既定の書式から変更する項目
 * @returns 日時の文字列
 */
export function formatDateTime(
    value: string | null | undefined,
    fallback = '-',
    options: Intl.DateTimeFormatOptions = {},
): string {
    if (!value) return fallback;
    return new Intl.DateTimeFormat('ja-JP', { ...DATE_TIME_OPTIONS, ...options }).format(new Date(value));
}


/**
 * 日時を `<input type="datetime-local">` の値（日本時間）に変換する。
 *
 * @param value - 日時（ISO 8601形式）
 * @returns 入力欄の値（日時がない場合は空文字列）
 */
export function toDateTimeInputValue(value: string | null): string {
    if (!value) return '';
    return new Date(new Date(value).getTime() + UTC_OFFSET_MS).toISOString().slice(0, 16);
}


/**
 * 日時を、日本時間のUTCからの時差を付けたISO 8601形式の文字列に変換する。
 *
 * @param value - 日時
 * @returns 日時の文字列（例: `2026-04-01T18:00:00+09:00`）
 */
export function toOffsetDateTime(value: Date): string {
    return `${new Date(value.getTime() + UTC_OFFSET_MS).toISOString().slice(0, 19)}${UTC_OFFSET}`;
}


/**
 * `<input type="datetime-local">` の値を、日本時間として日時に変換する。
 *
 * @param value - 入力欄の値
 * @returns 日時（未入力または不正な値の場合は null）
 */
export function parseDateTimeInputValue(value: string): Date | null {
    if (!value) return null;
    const date = new Date(`${value}${UTC_OFFSET}`);
    return Number.isNaN(date.getTime()) ? null : date;
}
