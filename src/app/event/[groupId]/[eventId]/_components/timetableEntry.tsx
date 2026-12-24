// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import { formatTimetableTime } from '@/utils/timetable';

import type { TimetableItem } from '@/utils/timetable';

/** タイムテーブルの項目の時間と内容 */
export default function TimetableEntry({ item, children }: {
    item: TimetableItem;
    /** 内容の下に表示する補足 */
    children?: React.ReactNode;
}) {
    return (
        <div className="min-w-0 sm:grid sm:grid-cols-[7rem_minmax(0,1fr)] sm:gap-4">
            <p className="text-sm leading-6 font-bold text-muted-foreground tabular-nums">
                {formatTimetableTime(item)}
            </p>
            <div className="min-w-0">
                <p className="font-bold wrap-anywhere">{item.title}</p>
                {item.place && (
                    <p className="mt-0.5 text-sm text-muted-foreground wrap-anywhere">場所: {item.place}</p>
                )}
                {item.description && (
                    <p className="mt-1 text-sm leading-relaxed whitespace-pre-wrap wrap-anywhere">{item.description}</p>
                )}
                {children}
            </div>
        </div>
    );
}
