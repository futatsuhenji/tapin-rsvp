// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useLayoutEffect, useRef } from 'react';

import { cn } from '@/lib/utils';

/** 画面全体を覆って表示するダイアログ（開いている間は、背後の内容を操作できない） */
export function Modal({ title, footer, onDismiss, role, descriptionId, className, children }: {
    title: string;
    /** 右下に配置する操作 */
    footer: React.ReactNode;
    /** 背景のクリックやEscapeキーで閉じるときに呼び出される */
    onDismiss: () => void;
    /** 応答を求めるメッセージには alertdialog を指定する */
    role?: 'alertdialog';
    /** 内容を説明する要素のID */
    descriptionId?: string;
    className?: string;
    children: React.ReactNode;
}) {
    const dialogReference = useRef<HTMLDialogElement>(null);

    // 閉じたときに元の要素へフォーカスを戻せるよう、DOMから取り除かれる前に close() を呼び出す
    useLayoutEffect(() => {
        const dialog = dialogReference.current;
        if (!dialog) return;
        dialog.showModal();
        return () => dialog.close();
    }, []);

    return (
        <dialog
            ref={dialogReference}
            role={role}
            aria-label={title}
            aria-describedby={descriptionId}
            className={cn(
                'm-auto w-[calc(100%-2rem)] max-w-lg rounded-lg border bg-card text-foreground shadow-xl',
                'backdrop:bg-black/60',
                className,
            )}
            onCancel={(event) => {
                // 表示の有無は呼び出し元の状態で管理する
                event.preventDefault();
                onDismiss();
            }}
            onMouseDown={(event) => {
                if (event.target === event.currentTarget) onDismiss();
            }}
        >
            <div className="p-6">
                <h2 className="text-lg font-bold wrap-anywhere">{title}</h2>
                {children}
                <div className="mt-6 flex flex-wrap justify-end gap-3">{footer}</div>
            </div>
        </dialog>
    );
}
