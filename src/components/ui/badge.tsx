// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import { ATTENDANCE_LABELS } from '@/utils/attendanceLabels';
import { cn } from '@/lib/utils';

import type { AttendanceType } from '@/db/enums';

const BADGE_TONES = {
    gray: 'bg-gray-100 text-gray-700',
    green: 'bg-emerald-100 text-emerald-800',
    sky: 'bg-sky-100 text-sky-800',
    amber: 'bg-amber-100 text-amber-800',
    red: 'bg-red-100 text-red-800',
    indigo: 'bg-indigo-100 text-indigo-800',
    /** 特に注意が必要な状態 */
    alert: 'bg-red-600 text-white',
} as const;

type BadgeTone = keyof typeof BADGE_TONES;

export function Badge({ tone = 'gray', className, ...properties }: React.ComponentProps<'span'> & {
    tone?: BadgeTone;
}) {
    return (
        <span
            className={cn(
                'inline-flex items-center rounded-full px-3 py-1 text-xs font-semibold',
                BADGE_TONES[tone],
                className,
            )}
            {...properties}
        />
    );
}

const ATTENDANCE_TONES: Record<AttendanceType, BadgeTone> = {
    PRESENCE: 'green',
    PRESENCE_PARTIALLY: 'amber',
    ABSENCE: 'red',
    UNANSWERED: 'gray',
};

/** 出欠を示すバッジ */
export function AttendanceBadge({ status, opened = false }: {
    status: AttendanceType;
    /** 未回答の場合に、招待メールを開封済みであることを示す */
    opened?: boolean;
}) {
    if (status === 'UNANSWERED' && opened) return <Badge tone="sky">未回答（開封済）</Badge>;
    return <Badge tone={ATTENDANCE_TONES[status]}>{ATTENDANCE_LABELS[status]}</Badge>;
}
