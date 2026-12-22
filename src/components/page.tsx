// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import { cn } from '@/lib/utils';

const PAGE_WIDTHS = {
    xl: 'max-w-xl',
    '2xl': 'max-w-2xl',
    '3xl': 'max-w-3xl',
    '4xl': 'max-w-4xl',
    '5xl': 'max-w-5xl',
    '6xl': 'max-w-6xl',
} as const;

/** ページの内容を中央に配置する領域 */
export function PageContainer({ width, className, children }: {
    width: keyof typeof PAGE_WIDTHS;
    className?: string;
    children: React.ReactNode;
}) {
    return <div className={cn('mx-auto px-4 py-10', PAGE_WIDTHS[width], className)}>{children}</div>;
}

/** 背景を含むページ全体 */
export function Page({ children, ...properties }: React.ComponentProps<typeof PageContainer>) {
    return (
        <div className="min-h-screen bg-gray-50">
            <PageContainer {...properties}>{children}</PageContainer>
        </div>
    );
}

/** ページの見出し（右側に操作を配置できる） */
export function PageHeader({ label, title, description, actions, className }: {
    /** 見出しの上に表示するページの種類 */
    label: string;
    title: string;
    description?: React.ReactNode;
    actions?: React.ReactNode;
    className?: string;
}) {
    return (
        <header className={cn('flex flex-col gap-3 md:flex-row md:items-center md:justify-between', className)}>
            <div>
                <p className="text-sm text-gray-500">{label}</p>
                <h1 className="text-3xl font-semibold text-gray-900">{title}</h1>
                {description && <div className="mt-1 space-y-1 text-sm text-gray-600">{description}</div>}
            </div>
            {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
        </header>
    );
}

/** 読込中・エラーなど、ページの内容の代わりに表示する文 */
export function PageMessage({ children }: { children: React.ReactNode }) {
    return (
        <div className="flex min-h-screen items-center justify-center bg-gray-50 text-gray-600">{children}</div>
    );
}
