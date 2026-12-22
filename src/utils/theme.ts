// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

/** 配色の設定（system: OSの設定に従う） */
export const THEMES = ['system', 'light', 'dark'] as const;

export type Theme = typeof THEMES[number];

/** 配色の設定を保持するCookieの名前 */
export const THEME_COOKIE = 'theme';

/** 配色の設定を保持する期間（秒） */
export const THEME_COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 365;

/**
 * Cookieの値を配色の設定として解釈する。
 *
 * @param value - Cookieの値
 * @returns 配色の設定（未設定または不正な値の場合は system）
 */
export function parseTheme(value: string | undefined): Theme {
    return THEMES.find((theme) => theme === value) ?? 'system';
}
