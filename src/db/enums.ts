// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

// クライアントコンポーネントからも参照できるよう、Drizzleに依存しない形で列挙型を定義する。


/** アンケート種別 */
export const SurveyType = {
    PRE_EVENT: 'PRE_EVENT',
    POST_EVENT: 'POST_EVENT',
    SCHEDULE: 'SCHEDULE',
} as const;
export type SurveyType = (typeof SurveyType)[keyof typeof SurveyType];


/** 出欠種別（未回答を含む） */
export const AttendanceType = {
    PRESENCE: 'PRESENCE',
    PRESENCE_PARTIALLY: 'PRESENCE_PARTIALLY',
    ABSENCE: 'ABSENCE',
    UNANSWERED: 'UNANSWERED',
} as const;
export type AttendanceType = (typeof AttendanceType)[keyof typeof AttendanceType];


/** 参加者から受信したメールの、管理者への転送 */
export const DirectMailForwarding = {
    /** 転送する */
    ENABLED: 'ENABLED',
    /** 転送するが、短時間に多くのメールが届いたため、以降の転送を止める */
    ENABLED_LAST: 'ENABLED_LAST',
    /** 短時間に多くのメールが届いたため、転送しない */
    LIMITED: 'LIMITED',
    /** 不在通知や不達通知などの自動送信メールのため、転送しない */
    AUTOMATIC: 'AUTOMATIC',
} as const;
export type DirectMailForwarding = (typeof DirectMailForwarding)[keyof typeof DirectMailForwarding];
