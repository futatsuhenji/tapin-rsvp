// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import { cn } from '@/lib/utils';

const TEXT_TONES = {
    default: 'text-foreground',
    muted: 'text-muted-foreground',
    success: 'text-present-ink',
    warn: 'text-partial-ink',
    error: 'text-destructive',
} as const;

/** 操作の結果などを伝える文 */
export function Message({ tone = 'default', className, ...properties }: React.ComponentProps<'p'> & {
    tone?: keyof typeof TEXT_TONES;
}) {
    return <p role={tone === 'error' ? 'alert' : undefined} className={cn('text-sm leading-relaxed', TEXT_TONES[tone], className)} {...properties} />;
}

const ALERT_TONES = {
    default: 'bg-card text-foreground',
    info: 'border-opened/50 bg-opened-soft text-opened-ink',
    success: 'border-present/50 bg-present-soft text-present-ink',
    warn: 'border-partial/60 bg-partial-soft text-partial-ink',
    error: 'border-absent/50 bg-absent-soft text-absent-ink',
} as const;

/** 枠で囲んで目立たせる通知 */
export function Alert({ tone = 'default', className, ...properties }: React.ComponentProps<'div'> & {
    tone?: keyof typeof ALERT_TONES;
}) {
    return (
        <div role={tone === 'error' ? 'alert' : undefined} className={cn('rounded-md border px-4 py-3 text-sm leading-relaxed', ALERT_TONES[tone], className)} {...properties} />
    );
}
