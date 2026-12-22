// SPDX-FileCopyrightText: 2026 iise2xqyz <iise2xqyz@gmail.com>
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/form';
import { Modal } from '@/components/ui/modal';

type InsertDialogProperties = {
    title: string;
    helperText?: string;
    onCancel: () => void;
    onConfirm: () => void;
    children: React.ReactNode;
};

/** エディタに挿入する内容を入力するダイアログ（入力欄でEnterキーを押しても確定できる） */
export function InsertDialog({ title, helperText, onCancel, onConfirm, children }: InsertDialogProperties) {
    return (
        <Modal
            title={title}
            onDismiss={onCancel}
            footer={(
                <>
                    <Button variant="ghost" size="lg" onClick={onCancel}>キャンセル</Button>
                    <Button variant="ghostPrimary" size="lg" onClick={onConfirm}>挿入</Button>
                </>
            )}
        >
            <div
                className="mt-4 space-y-3"
                onKeyDown={(event) => {
                    if (event.key === 'Enter') onConfirm();
                }}
            >
                {children}
            </div>
            {helperText && <p className="mt-3 text-xs text-gray-500">{helperText}</p>}
        </Modal>
    );
}

/** ダイアログ内の入力欄 */
export function InsertDialogField({ label, value, onChange, placeholder, autoFocus }: {
    label: string;
    value: string;
    onChange: (value: string) => void;
    placeholder?: string;
    autoFocus?: boolean;
}) {
    return (
        <Field label={label}>
            <Input
                value={value}
                onChange={(event) => onChange(event.target.value)}
                placeholder={placeholder}
                autoFocus={autoFocus}
            />
        </Field>
    );
}
