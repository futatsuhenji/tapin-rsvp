// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import { AttendanceType } from '@/generated/prisma/enums';


/** 参加者一覧の共有を有効にしたイベントの招待メールに記載する文言 */
export const VISITOR_LIST_SHARING_NOTICE = '※このイベントでは、出席と回答した方の氏名が、他の出席者に共有されます。';

/** 参加者一覧に掲載する（また、一覧を閲覧できる）出欠 */
export const SHARED_ATTENDANCE_TYPES: AttendanceType[] = [AttendanceType.PRESENCE, AttendanceType.PRESENCE_PARTIALLY];

/**
 * 招待メールに記載する、参加者一覧の共有についての文言を取得する。
 *
 * @param enabled - 参加者一覧の共有が有効かどうか
 * @returns HTMLメール用・テキストメール用の文言（共有しない場合は空文字列）
 */
export function getVisitorListSharingNotice(enabled: boolean): { html: string; text: string } {
    if (!enabled) return { html: '', text: '' };
    return {
        html: `<p style="margin:16px 0 0;font-size:12px;color:#475569;">${VISITOR_LIST_SHARING_NOTICE}</p>`,
        text: `\n\n${VISITOR_LIST_SHARING_NOTICE}`,
    };
}
