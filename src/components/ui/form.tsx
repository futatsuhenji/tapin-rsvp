// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import { cn } from '@/lib/utils';

const CONTROL_CLASS = [
    'w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-gray-900 shadow-sm',
    'focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500',
    'disabled:cursor-not-allowed disabled:border-gray-200 disabled:bg-gray-100 disabled:text-gray-500',
    'read-only:cursor-not-allowed read-only:border-gray-200 read-only:bg-gray-50 read-only:text-gray-700',
].join(' ');

export function Input({ className, ...properties }: React.ComponentProps<'input'>) {
    return <input className={cn(CONTROL_CLASS, className)} {...properties} />;
}

export function Textarea({ className, ...properties }: React.ComponentProps<'textarea'>) {
    return <textarea className={cn(CONTROL_CLASS, className)} {...properties} />;
}

/** ラベル付きのチェックボックス */
export function Checkbox({ className, children, ...properties }: Omit<React.ComponentProps<'input'>, 'type'>) {
    return (
        <label className={cn('inline-flex items-center gap-2 text-sm text-gray-700', className)}>
            <input
                type="checkbox"
                className="h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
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
            <span className="mb-1 block text-sm font-medium text-gray-700">
                {label}
                {required && <span className="ml-1 text-red-600">*</span>}
            </span>
            {children}
            {hint && <span className="mt-1 block text-xs text-gray-500">{hint}</span>}
        </Component>
    );
}
