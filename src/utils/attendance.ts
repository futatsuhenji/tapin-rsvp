// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

export type AttendanceAction = 'attend' | 'absence';

/**
 * 出欠登録用の認証URLを生成する。
 *
 * 認証URLは参加者ごとの秘密値を検証してイベント情報の表示と出欠登録のみに有効なトークンを発行し、
 * `redirectPath` へリダイレクトする。
 *
 * @param origin - アプリケーションのオリジン
 * @param token - 参加者ごとの秘密値（`Attendance.secret`）
 * @param redirectPath - 認証後のリダイレクト先（同一オリジン内のパス）
 * @returns 認証URL
 */
export const buildAttendanceAuthUrl = ({ origin, token, redirectPath }: {
    origin: string;
    token: string;
    redirectPath: string;
}): string => {
    const url = new URL('/api/auth/attendance', origin);
    url.searchParams.set('token', token);
    url.searchParams.set('redirectUrl', redirectPath);
    return url.toString();
};

/**
 * 出欠を直接登録するためのパスを生成する。
 *
 * @param groupId - イベントグループID
 * @param eventId - イベントID
 * @param action - 登録する出欠
 * @returns パス
 */
export const buildAttendanceRespondPath = ({ groupId, eventId, action }: {
    groupId: string;
    eventId: string;
    action: AttendanceAction;
}): string => `/api/events/${encodeURIComponent(groupId)}/${encodeURIComponent(eventId)}/respond/${action}`;

/**
 * メールに記載する、ワンクリックで出欠を登録するためのリンクを生成する。
 *
 * @returns 認証URLを経由して出欠を登録するリンク
 */
export const buildAttendanceLink = ({ origin, groupId, eventId, token, action }: {
    origin: string;
    groupId: string;
    eventId: string;
    token: string;
    action: AttendanceAction;
}): string => buildAttendanceAuthUrl({
    origin,
    token,
    redirectPath: buildAttendanceRespondPath({ groupId, eventId, action }),
});

/**
 * メールに記載する、イベントページ（出欠の確認・変更）へのリンクを生成する。
 *
 * @returns 認証URLを経由してイベントページを開くリンク
 */
export const buildEventPageLink = ({ origin, groupId, eventId, token }: {
    origin: string;
    groupId: string;
    eventId: string;
    token: string;
}): string => buildAttendanceAuthUrl({
    origin,
    token,
    redirectPath: `/event/${encodeURIComponent(groupId)}/${encodeURIComponent(eventId)}`,
});


/**
 * アンケートの回答ページのパスを生成する。
 *
 * @param groupId - イベントグループID
 * @param eventId - イベントID
 * @param surveyId - アンケートID
 * @returns パス
 */
export const buildSurveyPath = ({ groupId, eventId, surveyId }: {
    groupId: string;
    eventId: string;
    surveyId: string;
}): string => `/event/${[groupId, eventId, 'surveys', surveyId].map((part) => encodeURIComponent(part)).join('/')}`;


/**
 * 日程調整の回答ページのパスを生成する。
 *
 * 日程調整は1つのイベントに1つまでのため、作り直しても案内メールのリンクが使えるよう、日程調整のIDは含めない。
 *
 * @param groupId - イベントグループID
 * @param eventId - イベントID
 * @returns パス
 */
export const buildSchedulePath = ({ groupId, eventId }: {
    groupId: string;
    eventId: string;
}): string => `/event/${encodeURIComponent(groupId)}/${encodeURIComponent(eventId)}/schedule`;
