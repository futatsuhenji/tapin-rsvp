// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import Link from 'next/link';

import { cn } from '@/lib/utils';

/** 白背景・枠線付きの領域（入力や操作のまとまりに使う） */
export function Card({ as: Component = 'div', className, ...properties }: React.ComponentProps<'div'> & {
    as?: 'div' | 'section';
}) {
    return <Component className={cn('rounded-lg border bg-card p-5 sm:p-6', className)} {...properties} />;
}

/** カードの見出し（右側に補足情報や操作を配置できる） */
export function CardHeader({ title, description, children, className }: {
    title: React.ReactNode;
    description?: React.ReactNode;
    children?: React.ReactNode;
    className?: string;
}) {
    return (
        <div className={cn('flex flex-wrap items-start justify-between gap-3', className)}>
            <div className="min-w-0 flex-1 basis-60">
                <h2 className="text-lg font-bold">{title}</h2>
                {description && (
                    <p className="mt-1 max-w-prose text-sm leading-relaxed text-muted-foreground">{description}</p>
                )}
            </div>
            {children}
        </div>
    );
}

/** 一覧に表示する項目がない場合の表示 */
export function EmptyState({ title, children }: {
    title: string;
    /** 次に行うことの案内や操作 */
    children?: React.ReactNode;
}) {
    return (
        <div className="rounded-lg border border-dashed border-input px-6 py-12 text-center">
            <p className="font-bold">{title}</p>
            {children && <div className="mt-2 text-sm leading-relaxed text-muted-foreground">{children}</div>}
        </div>
    );
}

/** グループ・イベントなど、選んで開く項目の一覧 */
export function LinkList({ children }: { children: React.ReactNode }) {
    return <ul className="divide-y rounded-lg border bg-card">{children}</ul>;
}

/** `LinkList` の項目（行全体がリンクになり、右側に別の操作を配置できる） */
export function LinkListItem({ href, title, description, actions, children }: {
    href: string;
    title: string;
    description?: string | null;
    actions?: React.ReactNode;
    children?: React.ReactNode;
}) {
    return (
        <li
            className={cn(
                'relative flex flex-col gap-3 p-5 hover:bg-muted sm:flex-row sm:items-center sm:justify-between sm:gap-6',
                'first:rounded-t-lg last:rounded-b-lg has-[.link-list-target:focus-visible]:outline-2 outline-ring',
            )}
        >
            <div className="min-w-0">
                <h2 className="text-lg font-bold wrap-anywhere">
                    <Link href={href} className="link-list-target outline-none after:absolute after:inset-0">{title}</Link>
                </h2>
                {children}
                {description && (
                    <p className="mt-1 line-clamp-2 text-sm leading-relaxed text-muted-foreground">{description}</p>
                )}
            </div>
            {actions && <div className="relative shrink-0">{actions}</div>}
        </li>
    );
}

/** 日時・場所・金額など、項目名と値の一覧 */
export function Facts({ className, children }: { className?: string; children: React.ReactNode }) {
    return <dl className={cn('grid gap-x-8 gap-y-4', className)}>{children}</dl>;
}

export function Fact({ label, value, className, children }: {
    label: string;
    value: React.ReactNode;
    /** 値の表示を変える場合に指定する */
    className?: string;
    /** 値の下に表示する補足 */
    children?: React.ReactNode;
}) {
    return (
        <div className="min-w-0">
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="mt-1">
                <span className={cn('font-bold wrap-anywhere', className)}>{value}</span>
                {children && <div className="mt-0.5 text-sm text-muted-foreground">{children}</div>}
            </dd>
        </div>
    );
}
