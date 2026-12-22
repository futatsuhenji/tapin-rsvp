// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import { cn } from '@/lib/utils';

const CONTROL_CLASS = [
    // iOSで入力時に拡大されないよう、狭い画面では16pxとする
    'w-full rounded-md border border-input bg-card px-3 py-2 text-base sm:text-sm',
    'placeholder:text-muted-foreground/80',
    'focus:border-primary focus:outline-none focus:ring-2 focus:ring-ring/40',
    'disabled:cursor-not-allowed disabled:border-border disabled:bg-muted disabled:text-muted-foreground',
    'read-only:border-border read-only:bg-muted read-only:text-muted-foreground',
].join(' ');

export function Input({ className, ...properties }: React.ComponentProps<'input'>) {
    return <input className={cn(CONTROL_CLASS, 'min-h-11', className)} {...properties} />;
}

export function Textarea({ className, ...properties }: React.ComponentProps<'textarea'>) {
    return <textarea className={cn(CONTROL_CLASS, className)} {...properties} />;
}

export function Select({ className, ...properties }: React.ComponentProps<'select'>) {
    // `select` 要素は :read-only に該当するため、入力欄とは別に指定する
    return (
        <select
            className={cn(
                'min-h-11 w-full rounded-md border border-input bg-card px-3 py-2 text-base sm:text-sm',
                'focus:border-primary focus:outline-none focus:ring-2 focus:ring-ring/40',
                'disabled:cursor-not-allowed disabled:border-border disabled:bg-muted disabled:text-muted-foreground',
                className,
            )}
            {...properties}
        />
    );
}

/** ラベル付きのチェックボックス */
export function Checkbox({ className, children, ...properties }: Omit<React.ComponentProps<'input'>, 'type'>) {
    return (
        <label className={cn('inline-flex items-start gap-2 text-sm leading-6', className)}>
            <input
                type="checkbox"
                className="mt-1 h-4 w-4 shrink-0 accent-primary"
                {...properties}
            />
            <span>{children}</span>
        </label>
    );
}

/**
 * 項目名と入力欄の組。
 *
 * 項目名は `label` 要素により入力欄と関連付けられる。
 * チェックボックスのように `children` が `label` 要素を含む場合は `as="div"` を指定する。
 */
export function Field({ label, required, hint, as: Component = 'label', className, children }: {
    label: string;
    required?: boolean;
    /** 入力欄の下に表示する補足 */
    hint?: React.ReactNode;
    as?: 'label' | 'div';
    className?: string;
    children: React.ReactNode;
}) {
    return (
        <Component className={cn('block', className)}>
            <span className="mb-1.5 block text-sm font-bold">
                {label}
                {required && <span className="ml-2 text-xs font-normal text-destructive">必須</span>}
            </span>
            {children}
            {hint && <span className="mt-1.5 block text-xs leading-relaxed text-muted-foreground">{hint}</span>}
        </Component>
    );
}
