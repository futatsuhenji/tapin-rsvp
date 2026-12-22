// SPDX-FileCopyrightText: 2026 iise2xqyz <iise2xqyz@gmail.com>
// SPDX-License-Identifier: AGPL-3.0-only

import { cn } from '@/lib/utils';

export function IconButton({ active, onClick, label, children }: {
    /** 選択範囲に適用されているかどうか（切り替えではない操作では省略する） */
    active?: boolean;
    onClick: () => void;
    label: string;
    children: React.ReactNode;
}) {
    return (
        <button
            type="button"
            aria-label={label}
            aria-pressed={active}
            title={label}
            className={cn(
                'inline-flex h-9 w-9 items-center justify-center rounded-md transition-colors select-none',
                'outline-none focus-visible:ring-2 focus-visible:ring-ring',
                active ? 'bg-accent text-accent-foreground' : 'text-foreground hover:bg-secondary',
            )}
            onClick={onClick}
        >
            {children}
        </button>
    );
}
