// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import TimetableEntry from './timetableEntry';
import { Card } from '@/components/ui/card';
import { groupTimetableByDate, needsTimetableDates } from '@/utils/timetable';
import { getTimetableItems } from '@/utils/timetableItems';

import type { EventPeriod } from '@/utils/timetable';

/** 参加者向けのタイムテーブル（項目がなければ何も表示しない） */
export default async function EventTimetable({ eventId, period }: {
    eventId: string;
    period: EventPeriod;
}) {
    const items = await getTimetableItems(eventId);
    if (items.length === 0) return null;
    const showDates = needsTimetableDates(items, period);

    return (
        <Card as="section" className="mt-8">
            <h2 className="text-xl font-bold">タイムテーブル</h2>
            {groupTimetableByDate(items).map((group) => (
                <div key={group.date} className="mt-5">
                    {showDates && <h3 className="border-b pb-2 font-bold">{group.label}</h3>}
                    <ol className="divide-y">
                        {group.items.map((item) => (
                            <li key={item.id} className="py-3 last:pb-0"><TimetableEntry item={item} /></li>
                        ))}
                    </ol>
                </div>
            ))}
        </Card>
    );
}
