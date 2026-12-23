// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

const HOUR = 60;
const DAY = HOUR * 24;

/** 自動リマインドを送信する時期の選択肢（回答期限からさかのぼる時間（分）） */
export const REMINDER_OFFSETS: ReadonlyArray<{ minutes: number; label: string }> = [
    { minutes: DAY * 7, label: '回答期限の1週間前' },
    { minutes: DAY * 3, label: '回答期限の3日前' },
    { minutes: DAY * 2, label: '回答期限の2日前' },
    { minutes: DAY, label: '回答期限の1日前' },
    { minutes: HOUR * 12, label: '回答期限の12時間前' },
    { minutes: HOUR * 3, label: '回答期限の3時間前' },
];


/**
 * 自動リマインドを送信する日時を求める。
 *
 * @param schedule - 送信時期の指定
 * @param registrationEndsAt - 回答期限
 * @returns 送信する日時（回答期限が基準で、回答期限が未設定の場合は `null`）
 */
export function getReminderDueAt(
    schedule: { offsetMinutes: number | null; scheduledAt: Date | null },
    registrationEndsAt: Date | null,
): Date | null {
    if (schedule.scheduledAt) return schedule.scheduledAt;
    if (schedule.offsetMinutes === null || !registrationEndsAt) return null;
    return new Date(registrationEndsAt.getTime() - schedule.offsetMinutes * 60_000);
}
