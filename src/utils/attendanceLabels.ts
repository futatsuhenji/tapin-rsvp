// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import type { AttendanceType } from '@/db/enums';

/** 出欠の表記 */
export const ATTENDANCE_LABELS: Record<AttendanceType, string> = {
    PRESENCE: '出席',
    PRESENCE_PARTIALLY: '遅刻・早退',
    ABSENCE: '欠席',
    UNANSWERED: '未回答',
};

/** 受付・名簿での出欠の表記（未回答者は申込のみの参加者として扱う） */
export const RECEPTION_ATTENDANCE_LABELS: Record<AttendanceType, string> = {
    ...ATTENDANCE_LABELS,
    UNANSWERED: '参加申込者',
};
