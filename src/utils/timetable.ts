// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import { formatDateTime, toDateTimeInputValue } from '@/utils/dateTime';


/** 当日のタイムテーブルの項目 */
export type TimetableItem = {
    id: string;
    startsAt: string;
    endsAt: string | null;
    title: string;
    place: string | null;
    description: string | null;
};

/** イベントの開催時間 */
export type EventPeriod = { startsAt: string | null; endsAt: string | null };

/** 入力できる文字数 */
export const TIMETABLE_MAX_LENGTH = { title: 200, place: 200, description: 2000 } as const;

/** 日本時間での日付（YYYY-MM-DD） */
const getDateKey = (value: string) => toDateTimeInputValue(value).slice(0, 10);

const formatTime = (value: string) => formatDateTime(value, '', { year: undefined, month: undefined, day: undefined });


/**
 * タイムテーブルの項目を、開始日ごとにまとめる。
 *
 * @param items - 開始日時の順に並んだ項目
 * @returns 日付ごとの項目
 */
export function groupTimetableByDate(
    items: readonly TimetableItem[],
): Array<{ date: string; label: string; items: TimetableItem[] }> {
    const groups: Array<{ date: string; label: string; items: TimetableItem[] }> = [];
    for (const item of items) {
        const date = getDateKey(item.startsAt);
        const last = groups.at(-1);
        if (last?.date === date) {
            last.items.push(item);
        } else {
            const label = formatDateTime(item.startsAt, '', { weekday: 'short', hour: undefined, minute: undefined });
            groups.push({ date, label, items: [item] });
        }
    }
    return groups;
}


/**
 * タイムテーブルを日付で区切る必要があるかを判定する。
 *
 * すべての項目とイベントの開催時間が同じ日に収まる場合は、日付が明らかなため区切らない。
 *
 * @param items - タイムテーブルの項目
 * @param period - イベントの開催時間
 * @returns 日付で区切る場合は true
 */
export function needsTimetableDates(items: readonly TimetableItem[], period: EventPeriod): boolean {
    if (!period.startsAt) return true;
    const eventDate = getDateKey(period.startsAt);
    return (period.endsAt !== null && getDateKey(period.endsAt) !== eventDate)
        || items.some((item) => getDateKey(item.startsAt) !== eventDate);
}


/**
 * 項目の時間の表記を生成する。終了が翌日以降の場合は、終了の日付も含める。
 *
 * @param item - タイムテーブルの項目
 * @returns 時間の表記
 */
export function formatTimetableTime({ startsAt, endsAt }: Pick<TimetableItem, 'startsAt' | 'endsAt'>): string {
    if (!endsAt || endsAt === startsAt) return formatTime(startsAt);
    const end = getDateKey(endsAt) === getDateKey(startsAt)
        ? formatTime(endsAt)
        : formatDateTime(endsAt, '', { year: undefined });
    return `${formatTime(startsAt)}〜${end}`;
}


/**
 * 項目がイベントの開催時間から外れているかを判定する。未定の開始日時・終了日時とは比較しない。
 *
 * @param item - タイムテーブルの項目
 * @param period - イベントの開催時間
 * @returns 一部でも外れている場合は true
 */
export function isOutsideEventPeriod(
    { startsAt, endsAt }: Pick<TimetableItem, 'startsAt' | 'endsAt'>,
    period: EventPeriod,
): boolean {
    return (period.startsAt !== null && new Date(startsAt) < new Date(period.startsAt))
        || (period.endsAt !== null && new Date(endsAt ?? startsAt) > new Date(period.endsAt));
}
