// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import 'server-only';

import { and, eq } from 'drizzle-orm';

import { attendances, eventGroups, events, users } from '@/db/schema';
import { getDatabase } from '@/lib/database';
import { buildReceptionCheckinUrl, issueReceptionCode } from '@/utils/receptionCode';


/** ウォレットのパスに載せる内容 */
export type ReceptionPass = {
    eventId: string;
    userId: string;
    eventName: string;
    groupName: string | null;
    place: string | null;
    startsAt: Date | null;
    endsAt: Date | null;
    participantName: string | null;
    /** QRコードの内容（画面の受付用QRコードと同じURL） */
    checkinUrl: string;
};


/**
 * 参加者のウォレットのパスに載せる内容を取得する。
 *
 * @param groupId - イベントグループID
 * @param eventId - イベントID
 * @param userId - パスを保存する参加者（ログイン中の本人）のユーザーID
 * @returns パスに載せる内容（イベントの参加者でない場合は null）
 */
export async function getReceptionPass(
    groupId: string,
    eventId: string,
    userId: string,
): Promise<ReceptionPass | null> {
    const database = await getDatabase();
    const [row] = await database
        .select({
            groupId: events.groupId,
            eventName: events.name,
            groupName: eventGroups.name,
            place: events.place,
            startsAt: events.startsAt,
            endsAt: events.endsAt,
            participantName: users.name,
        })
        .from(attendances)
        .innerJoin(events, eq(events.id, attendances.eventId))
        .innerJoin(eventGroups, eq(eventGroups.id, events.groupId))
        .innerJoin(users, eq(users.id, attendances.userId))
        .where(and(eq(attendances.eventId, eventId), eq(attendances.userId, userId)));
    if (!row || row.groupId !== groupId) return null;

    return {
        eventId,
        userId,
        eventName: row.eventName.trim() || 'イベント',
        groupName: row.groupName.trim() || null,
        place: row.place?.trim() || null,
        startsAt: row.startsAt,
        endsAt: row.endsAt,
        participantName: row.participantName.trim() || null,
        checkinUrl: buildReceptionCheckinUrl({
            origin: process.env.NEXT_PUBLIC_APP_URL!,
            groupId,
            eventId,
            code: await issueReceptionCode(eventId, userId),
        }),
    };
}
