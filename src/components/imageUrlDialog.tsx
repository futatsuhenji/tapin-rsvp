// SPDX-FileCopyrightText: 2026 iise2xqyz <iise2xqyz@gmail.com>
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useState } from 'react';

import { InsertDialog, InsertDialogField } from './insertDialog';

export default function ImageUrlDialog({ onCancel, onConfirm }: {
    onCancel: () => void;
    /** 挿入できない場合は、その理由を返す */
    onConfirm: (url: string, alt: string) => string | null;
}) {
    const [url, setUrl] = useState('');
    const [alt, setAlt] = useState('');
    const [error, setError] = useState<string | null>(null);

    return (
        <InsertDialog
            title="画像を挿入"
            confirmLabel="挿入"
            helperText="受信者の設定によっては画像が表示されません。日時や場所などの大事な情報は、本文にも文字で書いてください。"
            error={error}
            onCancel={onCancel}
            onConfirm={() => setError(onConfirm(url, alt))}
        >
            <InsertDialogField
                label="画像のURL"
                value={url}
                onChange={setUrl}
                placeholder="https://example.com/map.png"
                hint="PNG・JPEG・GIF形式に対応しています。"
                autoFocus
            />
            <InsertDialogField
                label="画像の説明（任意）"
                value={alt}
                onChange={setAlt}
                placeholder="例: 会場の地図"
                hint="画像が表示されないときに、代わりに表示されます。"
            />
        </InsertDialog>
    );
}
