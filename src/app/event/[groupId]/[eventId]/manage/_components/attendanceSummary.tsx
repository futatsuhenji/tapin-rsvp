// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import { cn } from '@/lib/utils';

import type { ManageData } from '../actions';

/** 回答の内訳を、人数と1本の帯で示す */
export default function AttendanceSummary({ attendance }: { attendance: ManageData['attendance'] }) {
    const { total, opened } = attendance;
    const unopened = attendance.unanswered - opened;
    const answers = [
        { label: '出席', value: attendance.presence, color: 'bg-present' },
        { label: '遅刻・早退', value: attendance.partial, color: 'bg-partial' },
        { label: '欠席', value: attendance.absence, color: 'bg-absent' },
        { label: '未回答', value: attendance.unanswered, color: 'bg-unanswered' },
    ];
    // 未回答は、招待メールを開封済みかどうかで塗り分ける
    const segments = [
        ...answers.slice(0, 3),
        { label: '未回答（開封済）', value: opened, color: 'bg-opened' },
        { label: '未回答（未開封）', value: unopened, color: 'bg-unanswered' },
    ];

    return (
        <div>
            <dl className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-4">
                {answers.map(({ label, value, color }) => (
                    <div key={label}>
                        <dt className="flex items-center gap-2 text-sm">
                            <span aria-hidden="true" className={cn('h-3 w-3 forced-color-adjust-none rounded-xs', color)} />
                            {label}
                        </dt>
                        <dd className="mt-1 text-4xl font-bold tabular-nums">
                            {value}
                            <span className="ml-1 text-sm font-normal text-muted-foreground">名</span>
                        </dd>
                    </div>
                ))}
            </dl>
            <div aria-hidden="true" className="mt-5 flex h-4 forced-color-adjust-none gap-px overflow-hidden rounded-sm bg-secondary">
                {segments.filter(({ value }) => value > 0).map(({ label, value, color }) => (
                    <div key={label} className={color} style={{ width: `${(value / total) * 100}%` }} title={`${label} ${value}名`} />
                ))}
            </div>
            <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
                <span>対象 {total} 名</span>
                {attendance.unanswered > 0 && (
                    <span className="inline-flex items-center gap-1.5">
                        未回答のうち、招待メールを開封済み
                        <span aria-hidden="true" className="h-3 w-3 forced-color-adjust-none rounded-xs bg-opened" />
                        {opened} 名
                    </span>
                )}
            </p>
        </div>
    );
}
