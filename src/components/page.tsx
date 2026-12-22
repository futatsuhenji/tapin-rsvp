// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

const PAGE_WIDTHS = {
    md: 'max-w-md',
    xl: 'max-w-xl',
    '2xl': 'max-w-2xl',
    '3xl': 'max-w-3xl',
    '4xl': 'max-w-4xl',
    '5xl': 'max-w-5xl',
    '6xl': 'max-w-6xl',
} as const;

/** ページの内容を中央に配置する領域 */
export function Page({ width, className, children }: {
    width: keyof typeof PAGE_WIDTHS;
    className?: string;
    children: React.ReactNode;
}) {
    return <main className={cn('mx-auto px-4 pt-6 pb-20', PAGE_WIDTHS[width], className)}>{children}</main>;
}

/** ページの見出し（右側に操作を配置できる） */
export function PageHeader({ title, description, actions, className }: {
    title: string;
    description?: React.ReactNode;
    actions?: React.ReactNode;
    className?: string;
}) {
    return (
        <header className={cn('flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between', className)}>
            <div className="min-w-0">
                <h1 className="text-2xl font-bold wrap-anywhere">{title}</h1>
                {description && (
                    <div className="mt-2 max-w-prose space-y-1 text-sm leading-relaxed text-muted-foreground">
                        {description}
                    </div>
                )}
            </div>
            {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
        </header>
    );
}

/** 読込中・エラーなど、ページの内容の代わりに表示する文 */
export function PageMessage({ children, onRetry }: {
    children: React.ReactNode;
    /** 指定すると、もう一度試すためのボタンを表示する */
    onRetry?: () => void;
}) {
    return (
        <main
            role={onRetry ? 'alert' : 'status'}
            className="flex min-h-[50vh] flex-col items-center justify-center gap-4 px-4 text-muted-foreground"
        >
            <p>{children}</p>
            {onRetry && <Button variant="secondary" onClick={onRetry}>もう一度読み込む</Button>}
        </main>
    );
}
