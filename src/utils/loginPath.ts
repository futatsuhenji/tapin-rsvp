// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * ログイン後に指定のページへ戻るログインページのパスを組み立てる。
 *
 * 戻り先の検証は、ログイン時に `sanitizeRedirectPath` で行う。
 *
 * @param redirectPath - ログイン後に戻るパス
 * @returns ログインページのパス
 */
export function buildLoginPath(redirectPath: string): string {
    return `/login?${new URLSearchParams({ redirectUrl: redirectPath })}`;
}
