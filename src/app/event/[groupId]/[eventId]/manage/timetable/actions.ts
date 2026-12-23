// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use server';

import { and, eq } from 'drizzle-orm';
import { refresh } from 'next/cache';
import { z } from 'zod';

import { events, eventTimetableItems } from '@/db/schema';
import { getDatabase } from '@/lib/database';
import { failure, requireEventManager, success } from '@/utils/action';
import { TIMETABLE_MAX_LENGTH } from '@/utils/timetable';
import { getTimetableItems } from '@/utils/timetableItems';

import type { ActionResult } from '@/utils/action';
import type { EventPeriod, TimetableItem } from '@/utils/timetable';


export type TimetableItemInput = {
    /** 開始日時（ISO 8601形式） */
    startsAt: string;
    /** 終了日時（ISO 8601形式） */
    endsAt: string | null;
    title: string;
    place: string;
    description: string;
};

/** 未入力の場合は null とする文字列 */
const optionalText = (maxLength: number) => z.string().trim().max(maxLength).transform((value) => value || null);

const timetableItemSchema = z.object({
    startsAt: z.iso.datetime().transform((value) => new Date(value)),
    endsAt: z.iso.datetime().transform((value) => new Date(value)).nullable(),
    title: z.string().trim().min(1).max(TIMETABLE_MAX_LENGTH.title),
    place: optionalText(TIMETABLE_MAX_LENGTH.place),
    description: optionalText(TIMETABLE_MAX_LENGTH.description),
});


/**
 * 入力された項目を検証する。
 *
 * @param input - 入力された項目
 * @returns 保存する値
 */
function parseTimetableItem(input: TimetableItemInput): ActionResult<z.output<typeof timetableItemSchema>> {
    const parsed = timetableItemSchema.safeParse(input);
    if (!parsed.success) return failure('入力内容が正しくありません。');
    if (parsed.data.endsAt && parsed.data.endsAt < parsed.data.startsAt) {
        return failure('終了日時は、開始日時以降にしてください。');
    }
    return success(parsed.data);
}


/**
 * 編集用のタイムテーブルを取得する。
 *
 * @param groupId - グループID
 * @param eventId - イベントID
 * @returns 開始日時の順に並んだ項目と、イベントの開催時間
 */
export async function getEditableTimetable(
    groupId: string,
    eventId: string,
): Promise<{ items: TimetableItem[]; period: EventPeriod }> {
    await requireEventManager(groupId, eventId);
    const database = await getDatabase();
    const [event] = await database
        .select({ startsAt: events.startsAt, endsAt: events.endsAt })
        .from(events)
        .where(eq(events.id, eventId));
    if (!event) throw new Error('Event not found');

    return {
        items: await getTimetableItems(eventId),
        period: {
            startsAt: event.startsAt?.toISOString() ?? null,
            endsAt: event.endsAt?.toISOString() ?? null,
        },
    };
}


/**
 * タイムテーブルに項目を追加する。
 *
 * @param groupId - グループID
 * @param eventId - イベントID
 * @param input - 追加する項目
 */
export async function addTimetableItem(
    groupId: string,
    eventId: string,
    input: TimetableItemInput,
): Promise<ActionResult> {
    await requireEventManager(groupId, eventId);
    const parsed = parseTimetableItem(input);
    if (!parsed.ok) return parsed;

    const database = await getDatabase();
    await database.insert(eventTimetableItems).values({ eventId, ...parsed.data });
    refresh();
    return success();
}


/**
 * タイムテーブルの項目を更新する。
 *
 * @param groupId - グループID
 * @param eventId - イベントID
 * @param itemId - 更新する項目のID
 * @param input - 更新後の項目
 */
export async function updateTimetableItem(
    groupId: string,
    eventId: string,
    itemId: string,
    input: TimetableItemInput,
): Promise<ActionResult> {
    await requireEventManager(groupId, eventId);
    const parsed = parseTimetableItem(input);
    if (!parsed.ok) return parsed;

    const database = await getDatabase();
    // 他のイベントの項目を変更できないよう、イベントIDも条件に含める
    const updated = await database.update(eventTimetableItems)
        .set(parsed.data)
        .where(and(eq(eventTimetableItems.id, itemId), eq(eventTimetableItems.eventId, eventId)))
        .returning({ id: eventTimetableItems.id });
    if (updated.length === 0) return failure('項目が見つかりません。');
    refresh();
    return success();
}


/**
 * タイムテーブルの項目を削除する。
 *
 * @param groupId - グループID
 * @param eventId - イベントID
 * @param itemId - 削除する項目のID
 */
export async function removeTimetableItem(groupId: string, eventId: string, itemId: string): Promise<ActionResult> {
    await requireEventManager(groupId, eventId);
    const database = await getDatabase();
    // 他のイベントの項目を削除できないよう、イベントIDも条件に含める
    const deleted = await database.delete(eventTimetableItems)
        .where(and(eq(eventTimetableItems.id, itemId), eq(eventTimetableItems.eventId, eventId)))
        .returning({ id: eventTimetableItems.id });
    if (deleted.length === 0) return failure('項目が見つかりません。');
    refresh();
    return success();
}
