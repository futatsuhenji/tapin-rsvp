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


/** 自動リマインドの状態 */
export const ReminderScheduleStatus = {
    /** 送信待ち */
    PENDING: 'PENDING',
    /** 送信中 */
    SENDING: 'SENDING',
    /** 送信済み（一部の送信に失敗した場合を含む） */
    SENT: 'SENT',
    /** 送信に失敗した */
    FAILED: 'FAILED',
    /** 送信の必要がない、または送信できない状態だったため、送信しなかった */
    SKIPPED: 'SKIPPED',
} as const;
export type ReminderScheduleStatus = (typeof ReminderScheduleStatus)[keyof typeof ReminderScheduleStatus];


/** イベント・グループの管理者の役割（強い順） */
export const AdministratorRole = {
    /** 管理者（すべての操作） */
    ADMINISTRATOR: 'ADMINISTRATOR',
    /** 受付担当（当日受付と会費徴収のみ） */
    RECEPTIONIST: 'RECEPTIONIST',
    /** 閲覧者（閲覧のみ） */
    VIEWER: 'VIEWER',
} as const;
export type AdministratorRole = (typeof AdministratorRole)[keyof typeof AdministratorRole];
