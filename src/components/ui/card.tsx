// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import { cn } from '@/lib/utils';

/** 白背景・枠線付きの領域 */
export function Card({ as: Component = 'div', className, ...properties }: React.ComponentProps<'div'> & {
    as?: 'div' | 'section';
}) {
    return (
        <Component
            className={cn('rounded-lg border border-gray-200 bg-white p-6 shadow-sm', className)}
            {...properties}
        />
    );
}

/** カードの見出し（右側に補足情報や操作を配置できる） */
export function CardHeader({ title, description, children, className }: {
    title: React.ReactNode;
    description?: React.ReactNode;
    children?: React.ReactNode;
    className?: string;
}) {
    return (
        <div className={cn('flex flex-wrap items-center justify-between gap-3', className)}>
            <div className="flex-1 basis-60">
                <h2 className="text-lg font-semibold text-gray-900">{title}</h2>
                {description && <p className="text-sm text-gray-600">{description}</p>}
            </div>
            {children}
        </div>
    );
}

/** 一覧に表示する項目がない場合の表示 */
export function EmptyCard({ children }: { children: React.ReactNode }) {
    return <Card className="text-center text-gray-600">{children}</Card>;
}

/** グループ・イベントなどの一覧の項目 */
export function ListItemCard({ title, description, actions, children }: {
    title: string;
    description: string | null;
    actions: React.ReactNode;
    children?: React.ReactNode;
}) {
    return (
        <Card className="flex flex-col gap-3 p-5">
            <div>
                <h2 className="text-xl font-semibold text-gray-900">{title}</h2>
                {description && <p className="mt-1 text-sm text-gray-700 line-clamp-2">{description}</p>}
            </div>
            {children}
            <div className="flex gap-3">{actions}</div>
        </Card>
    );
}

const STAT_TONES = {
    default: 'border-gray-200 bg-white text-gray-900',
    success: 'border-emerald-100 bg-emerald-50 text-emerald-900',
    warn: 'border-amber-100 bg-amber-50 text-amber-900',
} as const;

/** 項目名と値を表示するカード */
export function StatCard({ label, value, tone = 'default', valueClassName, children }: {
    label: string;
    value: React.ReactNode;
    tone?: keyof typeof STAT_TONES;
    valueClassName?: string;
    /** 値の下に表示する補足 */
    children?: React.ReactNode;
}) {
    return (
        <Card className={cn('p-4', STAT_TONES[tone])}>
            <p className="text-sm text-gray-500">{label}</p>
            <p className={cn('mt-1 text-2xl font-semibold', valueClassName)}>{value}</p>
            {children && <div className="text-sm text-gray-600">{children}</div>}
        </Card>
    );
}
