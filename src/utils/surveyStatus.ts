// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

/** アンケートの受付状況 */
export type SurveyStatus = 'draft' | 'open' | 'closed';

/** 受付状況の判定に用いる日時 */
export type SurveyPeriod = {
    publishedAt: Date | null;
    closesAt: Date | null;
    closedAt: Date | null;
};


/**
 * アンケートの受付状況を判定する。
 *
 * @param period - 公開・締切・受付終了の日時
 * @param now - 判定の基準とする日時
 * @returns 下書き・受付中・受付終了のいずれか
 */
export function getSurveyStatus(
    { publishedAt, closesAt, closedAt }: SurveyPeriod,
    now: Date = new Date(),
): SurveyStatus {
    if (!publishedAt) return 'draft';
    if (closedAt || (closesAt && closesAt <= now)) return 'closed';
    return 'open';
}
