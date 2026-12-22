// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import { cn } from '@/lib/utils';

const TEXT_TONES = {
    default: 'text-gray-700',
    muted: 'text-gray-500',
    success: 'text-emerald-600',
    warn: 'text-amber-700',
    error: 'text-red-600',
} as const;

/** 操作の結果などを伝える文 */
export function Message({ tone = 'default', className, ...properties }: React.ComponentProps<'p'> & {
    tone?: keyof typeof TEXT_TONES;
}) {
    return <p className={cn('text-sm', TEXT_TONES[tone], className)} {...properties} />;
}

const ALERT_TONES = {
    default: 'border-gray-200 bg-white text-gray-700',
    info: 'border-sky-200 bg-sky-50 text-sky-800',
    success: 'border-emerald-200 bg-emerald-50 text-emerald-800',
    warn: 'border-amber-200 bg-amber-50 text-amber-800',
    error: 'border-red-200 bg-red-50 text-red-800',
} as const;

/** 枠で囲んで目立たせる通知 */
export function Alert({ tone = 'default', className, ...properties }: React.ComponentProps<'div'> & {
    tone?: keyof typeof ALERT_TONES;
}) {
    return (
        <div className={cn('rounded-md border px-4 py-3 text-sm', ALERT_TONES[tone], className)} {...properties} />
    );
}
