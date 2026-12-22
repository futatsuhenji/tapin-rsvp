// SPDX-FileCopyrightText: 2026 iise2xqyz <iise2xqyz@gmail.com>
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { InsertDialog, InsertDialogField } from './insertDialog';

type Properties = {
    open: boolean;
    title?: string;

    linkUrl: string;
    setLinkUrl: (v: string) => void;

    onCancel: () => void;
    onConfirm: (linkUrl: string) => void;

    helperText?: string;
};

export default function LinkDialog({
    open,
    title = 'リンクを設定',
    linkUrl,
    setLinkUrl,
    onCancel,
    onConfirm,
    helperText = '',
}: Properties) {
    if (!open) return null;

    return (
        <InsertDialog title={title} helperText={helperText} onCancel={onCancel} onConfirm={() => onConfirm(linkUrl)}>
            <InsertDialogField
                label="URL"
                value={linkUrl}
                onChange={setLinkUrl}
                placeholder="https://example.com"
                autoFocus
            />
        </InsertDialog>
    );
}
