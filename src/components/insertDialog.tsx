// SPDX-FileCopyrightText: 2026 iise2xqyz <iise2xqyz@gmail.com>
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/form';
import { Message } from '@/components/ui/message';
import { Modal } from '@/components/ui/modal';

type InsertDialogProperties = {
    title: string;
    confirmLabel: string;
    helperText?: string;
    /** 入力内容の誤り */
    error: string | null;
    /** 確定・キャンセル以外の操作 */
    extraAction?: React.ReactNode;
    onCancel: () => void;
    onConfirm: () => void;
    children: React.ReactNode;
};

/** エディタに挿入する内容を入力するダイアログ（入力欄でEnterキーを押しても確定できる） */
export function InsertDialog({
    title,
    confirmLabel,
    helperText,
    error,
    extraAction,
    onCancel,
    onConfirm,
    children,
}: InsertDialogProperties) {
    return (
        <Modal
            title={title}
            onDismiss={onCancel}
            footer={(
                <>
                    {extraAction}
                    <Button variant="secondary" onClick={onCancel}>キャンセル</Button>
                    <Button onClick={onConfirm}>{confirmLabel}</Button>
                </>
            )}
        >
            <div
                className="mt-4 space-y-3"
                onKeyDown={(event) => {
                    // 日本語入力の変換を確定するEnterキーでは確定しない
                    if (event.key === 'Enter' && !event.nativeEvent.isComposing) onConfirm();
                }}
            >
                {children}
            </div>
            {error && <Message tone="error" role="alert" className="mt-3">{error}</Message>}
            {helperText && <p className="mt-3 text-xs text-muted-foreground">{helperText}</p>}
        </Modal>
    );
}

/** ダイアログ内の入力欄 */
export function InsertDialogField({ label, value, onChange, placeholder, hint, autoFocus }: {
    label: string;
    value: string;
    onChange: (value: string) => void;
    placeholder?: string;
    hint?: string;
    autoFocus?: boolean;
}) {
    return (
        <Field label={label} hint={hint}>
            <Input
                value={value}
                onChange={(event) => onChange(event.target.value)}
                placeholder={placeholder}
                autoFocus={autoFocus}
            />
        </Field>
    );
}
