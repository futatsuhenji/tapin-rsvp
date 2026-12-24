// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

// 日程調整の表記と、画面でも用いる値（クライアントコンポーネントからも参照する）。

import { formatDateTime, toDateTimeInputValue } from '@/utils/dateTime';

import type { ScheduleChoice, ScheduleStatus } from '@/utils/schedule';

/** 1つの日程調整に登録できる候補日の数 */
export const MAX_CANDIDATES = 30;

/** 回答のコメントの最大文字数 */
export const MAX_SCHEDULE_COMMENT_LENGTH = 1000;

/** 候補日への回答の表記（色だけでなく、記号と文でも区別する） */
export const SCHEDULE_CHOICES: ReadonlyArray<{
    value: ScheduleChoice;
    symbol: string;
    label: string;
    description: string;
}> = [
    { value: 'yes', symbol: '○', label: '参加できる', description: '参加できます。' },
    {
        value: 'maybe',
        symbol: '△',
        label: '調整が必要',
        description: 'まだ予定がわからない、調整すれば参加できる、一部の時間だけ参加できるなど。',
    },
    { value: 'no', symbol: '×', label: '参加できない', description: '参加できません。' },
];

/** 日程調整の状態の表記 */
export const SCHEDULE_STATUS_LABELS: Record<ScheduleStatus, string> = {
    draft: '下書き',
    open: '受付中',
    closed: '受付終了',
    decided: '日程確定',
};

/** 記名式であることの案内（回答画面と案内メールに記載する） */
export const NAMED_SCHEDULE_NOTICE = 'この日程調整は記名式です。主催者は、誰の回答かを確認できます。';


/**
 * 開始日時と終了日時を、曜日付きの1つの文字列にする。終了が同じ日の場合は、終了の日付を省略する。
 *
 * @param period - 開始日時と終了日時（ISO 8601形式）
 * @param options - 既定の書式から変更する項目
 * @returns 日時の文字列（日時がない場合は「未定」）
 */
export function formatPeriod(
    { startsAt, endsAt }: { startsAt: string | null; endsAt: string | null },
    options: Intl.DateTimeFormatOptions = {},
): string {
    const format = { month: 'long', weekday: 'short', ...options } as const;
    if (!startsAt) return endsAt ? `${formatDateTime(endsAt, undefined, format)} まで` : '未定';
    const start = formatDateTime(startsAt, undefined, format);
    if (!endsAt) return `${start} 〜`;

    const [startDate] = toDateTimeInputValue(startsAt).split('T');
    const [endDate, endTime] = toDateTimeInputValue(endsAt).split('T');
    if (startDate === endDate) return `${start} 〜 ${endTime}`;
    const isSameYear = startDate.slice(0, 4) === endDate.slice(0, 4);
    return `${start} 〜 ${formatDateTime(endsAt, undefined, isSameYear ? { ...format, year: undefined } : format)}`;
}
