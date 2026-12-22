// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import { ATTENDANCE_LABELS } from '@/utils/attendanceLabels';
import { cn } from '@/lib/utils';

import type { AttendanceType } from '@/db/enums';

const BADGE_TONES = {
    gray: 'bg-secondary text-muted-foreground',
    green: 'bg-present-soft text-present-ink',
    blue: 'bg-opened-soft text-opened-ink',
    amber: 'bg-partial-soft text-partial-ink',
    red: 'bg-absent-soft text-absent-ink',
    /** 特に注意が必要な状態 */
    alert: 'bg-destructive text-destructive-foreground',
} as const;

type BadgeTone = keyof typeof BADGE_TONES;

export function Badge({ tone = 'gray', className, ...properties }: React.ComponentProps<'span'> & {
    tone?: BadgeTone;
}) {
    return (
        <span
            className={cn(
                'inline-flex items-center rounded-sm px-2 py-0.5 text-xs font-bold whitespace-nowrap',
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
    if (status === 'UNANSWERED' && opened) return <Badge tone="blue">未回答（開封済）</Badge>;
    return <Badge tone={ATTENDANCE_TONES[status]}>{ATTENDANCE_LABELS[status]}</Badge>;
}
