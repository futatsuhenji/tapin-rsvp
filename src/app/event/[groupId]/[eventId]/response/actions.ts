// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-FileCopyrightText: 2026 Yu Yokoyama <25w6105e@shinshu-u.ac.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use server';

import { eq } from 'drizzle-orm';

import { eventGroups, events } from '@/db/schema';
import { getDatabase } from '@/lib/database';


/**
 * 出欠回答完了ページに表示するイベント情報を取得する。
 *
 * @param groupId - グループID
 * @param eventId - イベントID
 * @returns イベント情報、またはnull（イベントが存在しない場合）
 */
export async function getResponseEventInfo(groupId: string, eventId: string): Promise<{
    groupName: string;
    eventName: string;
    startsAt: string | null;
    endsAt: string | null;
    place: string | null;
} | null> {
    const database = await getDatabase();
    const [event] = await database
        .select({
            name: events.name,
            startsAt: events.startsAt,
            endsAt: events.endsAt,
            place: events.place,
            group: { name: eventGroups.name, id: eventGroups.id },
        })
        .from(events)
        .innerJoin(eventGroups, eq(eventGroups.id, events.groupId))
        .where(eq(events.id, eventId));

    if (!event || event.group.id !== groupId) return null;

    return {
        groupName: event.group.name,
        eventName: event.name,
        startsAt: event.startsAt?.toISOString() ?? null,
        endsAt: event.endsAt?.toISOString() ?? null,
        place: event.place,
    };
}
