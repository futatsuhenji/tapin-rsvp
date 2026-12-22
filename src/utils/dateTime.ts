// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

const DATE_TIME_OPTIONS: Intl.DateTimeFormatOptions = {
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
