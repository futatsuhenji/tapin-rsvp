// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { usePathname } from 'next/navigation';
import { createContext, use, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';

import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/modal';

type AlertOptions = {
    title: string;
    /** 補足（改行はそのまま表示する） */
    message?: string;
};

type ConfirmOptions = AlertOptions & {
    /** 実行するボタンの表記 */
    confirmLabel: string;
    /** 削除などの取り消せない操作か */
    isDanger?: boolean;
};

type Dialogs = {
    /** メッセージを表示し、閉じられるまで待つ */
    alert: (options: AlertOptions) => Promise<void>;
    /** 操作を実行してよいかを尋ねる（キャンセルしたときは false） */
    confirm: (options: ConfirmOptions) => Promise<boolean>;
};

type DialogRequest = AlertOptions & Partial<ConfirmOptions> & {
    id: number;
    resolve: (confirmed: boolean) => void;
};

const DialogContext = createContext<Dialogs | null>(null);

/** `alert()` と `confirm()` の代わりに使う、アプリ内のダイアログ */
export function useDialogs(): Dialogs {
    const dialogs = use(DialogContext);
    if (!dialogs) throw new Error('useDialogs must be used within DialogProvider');
    return dialogs;
}

export default function DialogProvider({ children }: { children: React.ReactNode }) {
    // 表示中に別のダイアログが要求されたときは、閉じられてから順に表示する
    const [requests, setRequests] = useState<readonly DialogRequest[]>([]);
    const nextId = useRef(0);

    const open = useCallback((options: AlertOptions & Partial<ConfirmOptions>) => (
        new Promise<boolean>((resolve) => {
            const id = nextId.current++;
            setRequests((previous) => [...previous, { ...options, id, resolve }]);
        })
    ), []);

    const dialogs = useMemo<Dialogs>(() => ({
        alert: async (options) => {
            await open(options);
        },
        confirm: open,
    }), [open]);

    const settle = ({ id, resolve }: DialogRequest, confirmed: boolean) => {
        resolve(confirmed);
        setRequests((previous) => previous.filter((request) => request.id !== id));
    };

    const current = requests.at(0);

    return (
        <DialogContext value={dialogs}>
            {children}
            {current && (
                <RequestDialog
                    key={current.id}
                    request={current}
                    onSettle={(confirmed) => settle(current, confirmed)}
                />
            )}
        </DialogContext>
    );
}

function RequestDialog({ request, onSettle }: {
    request: DialogRequest;
    onSettle: (confirmed: boolean) => void;
}) {
    const { title, message, confirmLabel, isDanger } = request;
    const messageId = useId();
    const pathname = usePathname();
    const [openedPathname] = useState(pathname);

    // ブラウザの「戻る」などで画面が変わったら、元の画面の操作は実行しない
    useEffect(() => {
        if (pathname !== openedPathname) onSettle(false);
    }, [pathname, openedPathname, onSettle]);

    return (
        <Modal
            title={title}
            role="alertdialog"
            descriptionId={message ? messageId : undefined}
            className="max-w-md"
            onDismiss={() => onSettle(false)}
            footer={confirmLabel ? (
                <>
                    <Button variant="secondary" onClick={() => onSettle(false)}>キャンセル</Button>
                    <Button variant={isDanger ? 'danger' : 'primary'} onClick={() => onSettle(true)}>{confirmLabel}</Button>
                </>
            ) : (
                <Button onClick={() => onSettle(true)}>閉じる</Button>
            )}
        >
            {message && (
                <p id={messageId} className="mt-3 text-sm leading-relaxed whitespace-pre-wrap wrap-anywhere">{message}</p>
            )}
        </Modal>
    );
}
