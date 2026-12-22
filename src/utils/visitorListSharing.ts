// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import { AttendanceType } from '@/db/enums';


/** 参加者一覧の共有を有効にしたイベントの招待メールに記載する文言 */
export const VISITOR_LIST_SHARING_NOTICE = '※このイベントでは、出席と回答した方の氏名が、他の出席者に共有されます。';

/** 参加者一覧に掲載する（また、一覧を閲覧できる）出欠 */
export const SHARED_ATTENDANCE_TYPES: AttendanceType[] = [AttendanceType.PRESENCE, AttendanceType.PRESENCE_PARTIALLY];
