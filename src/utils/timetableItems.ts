// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import 'server-only';

import { asc, eq } from 'drizzle-orm';

import { eventTimetableItems } from '@/db/schema';
import { getDatabase } from '@/lib/database';

import type { TimetableItem } from '@/utils/timetable';


/**
 * イベントのタイムテーブルを取得する。権限の確認は呼び出し元で行う。
 *
 * @param eventId - イベントID
 * @returns 開始日時の順に並んだ項目
 */
export async function getTimetableItems(eventId: string): Promise<TimetableItem[]> {
    const database = await getDatabase();
    const items = await database
        .select({
            id: eventTimetableItems.id,
            startsAt: eventTimetableItems.startsAt,
            endsAt: eventTimetableItems.endsAt,
            title: eventTimetableItems.title,
            place: eventTimetableItems.place,
            description: eventTimetableItems.description,
        })
        .from(eventTimetableItems)
        .where(eq(eventTimetableItems.eventId, eventId))
        // 同じ時刻に始まる項目の順番が、表示のたびに変わらないようにする
        .orderBy(
            asc(eventTimetableItems.startsAt),
            asc(eventTimetableItems.endsAt),
            asc(eventTimetableItems.createdAt),
            asc(eventTimetableItems.id),
        );
    return items.map((item) => ({
        ...item,
        startsAt: item.startsAt.toISOString(),
        endsAt: item.endsAt?.toISOString() ?? null,
    }));
}
