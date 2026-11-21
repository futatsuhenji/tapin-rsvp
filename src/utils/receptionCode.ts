// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import { createHmac, timingSafeEqual } from 'node:crypto';

import { getEnvironmentValueOrThrow } from '@/utils/environ';


/** 受付コードに含める署名の長さ（Base64URLの文字数。22文字で128ビット以上） */
const SIGNATURE_LENGTH = 22;


async function sign(eventId: string, userId: string): Promise<string> {
    const secret = await getEnvironmentValueOrThrow('JWT_SECRET');
    return createHmac('sha256', secret)
        .update(`reception:${eventId}:${userId}`)
        .digest('base64url')
        .slice(0, SIGNATURE_LENGTH);
}


/**
 * 参加者の受付コードを生成する。
 *
 * 受付コードは参加者のユーザーIDとその署名からなり、イベントごとに異なる。
 * 出欠登録用の秘密値（`Attendance.secret`）とは別のものであり、QRコードとして画面に表示しても
 * 出欠の回答などには使用できない。
 *
 * @param eventId - イベントID
 * @param userId - 参加者のユーザーID
 * @returns 受付コード
 */
export async function issueReceptionCode(eventId: string, userId: string): Promise<string> {
    return `${userId}.${await sign(eventId, userId)}`;
}


/**
 * 受付コードを検証する。
 *
 * @param eventId - 受付を行うイベントのID
 * @param code - 読み取った受付コード
 * @returns 参加者のユーザーID（不正なコードの場合は null）
 */
export async function verifyReceptionCode(eventId: string, code: string): Promise<string | null> {
    const parts = code.split('.');
    if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
    const [userId, signature] = parts;
    const expected = Buffer.from(await sign(eventId, userId));
    const actual = Buffer.from(signature);
    return actual.length === expected.length && timingSafeEqual(actual, expected) ? userId : null;
}


/**
 * 受付コードを読み取ったときに開く、受付用のURLを生成する。
 *
 * 管理者がスマートフォンのカメラなどでQRコードを読み取ると、このURLが開いて受付が行われる。
 *
 * @returns 受付用のURL
 */
export function buildReceptionCheckinUrl({ origin, groupId, eventId, code }: {
    origin: string;
    groupId: string;
    eventId: string;
    code: string;
}): string {
    const url = new URL(
        `/event/${encodeURIComponent(groupId)}/${encodeURIComponent(eventId)}/manage/receptions/checkin`,
        origin,
    );
    url.searchParams.set('code', code);
    return url.toString();
}
