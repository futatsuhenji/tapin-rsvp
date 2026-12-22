// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import { cn } from '@/lib/utils';

/** 画面全体を覆って表示するダイアログ */
export function Modal({ title, footer, onDismiss, className, children }: {
    title: string;
    /** 右下に配置する操作 */
    footer: React.ReactNode;
    /** 背景のクリックやEscapeキーで閉じる場合に指定する */
    onDismiss?: () => void;
    className?: string;
    children: React.ReactNode;
}) {
    return (
        <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
            role="dialog"
            aria-modal="true"
            aria-label={title}
            onMouseDown={(event) => {
                if (event.target === event.currentTarget) onDismiss?.();
            }}
            onKeyDown={(event) => {
                if (event.key === 'Escape') onDismiss?.();
            }}
        >
            <div className={cn('w-full max-w-lg rounded-lg bg-white p-6 shadow-xl', className)}>
                <h3 className="text-lg font-semibold text-gray-900">{title}</h3>
                {children}
                <div className="mt-6 flex flex-wrap justify-end gap-3">{footer}</div>
            </div>
        </div>
    );
}
