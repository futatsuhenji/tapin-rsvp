// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

/** ライセンス名を表示用に変換する */
export function formatLicenseName(license: string): string {
    return license === 'Unknown' ? 'ライセンス名の記載なし' : license;
}
