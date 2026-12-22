// SPDX-FileCopyrightText: 2026 iise2xqyz <iise2xqyz@gmail.com>
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { InsertDialog, InsertDialogField } from './insertDialog';

type Properties = {
    open: boolean;
    title?: string;

    imageUrl: string;
    setImageUrl: (v: string) => void;

    imageAlt: string;
    setImageAlt: (v: string) => void;

    onCancel: () => void;
    onConfirm: () => void;

    helperText?: string;
};

export default function ImageUrlDialog({
    open,
    title = '画像URLを挿入',
    imageUrl,
    setImageUrl,
    imageAlt,
    setImageAlt,
    onCancel,
    onConfirm,
    helperText = '注：メールでは外部画像が既定でブロックされる場合があります。本文が画像依存にならないようにしてください。',
}: Properties) {
    if (!open) return null;

    return (
        <InsertDialog title={title} helperText={helperText} onCancel={onCancel} onConfirm={onConfirm}>
            <InsertDialogField
                label="画像URL（必須）"
                value={imageUrl}
                onChange={setImageUrl}
                placeholder="https://example.com/image.png"
                autoFocus
            />
            <InsertDialogField
                label="代替テキスト（任意）"
                value={imageAlt}
                onChange={setImageAlt}
                placeholder="例：会場地図"
            />
        </InsertDialog>
    );
}
