// SPDX-FileCopyrightText: 2026 iise2xqyz <iise2xqyz@gmail.com>
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { InsertDialog, InsertDialogField } from './insertDialog';

export default function LinkDialog({ initialUrl, onCancel, onConfirm, onRemove }: {
    /** 選択範囲に設定済みのリンク先（未設定の場合は空文字列） */
    initialUrl: string;
    onCancel: () => void;
    /** 設定できない場合は、その理由を返す */
    onConfirm: (url: string) => string | null;
    onRemove: () => void;
}) {
    const [url, setUrl] = useState(initialUrl);
    const [error, setError] = useState<string | null>(null);

    return (
        <InsertDialog
            title={initialUrl ? 'リンクを編集' : 'リンクを設定'}
            confirmLabel="設定"
            error={error}
            extraAction={initialUrl && (
                <Button variant="danger" className="mr-auto" onClick={onRemove}>リンクを解除</Button>
            )}
            onCancel={onCancel}
            onConfirm={() => setError(onConfirm(url))}
        >
            <InsertDialogField
                label="リンク先のURL"
                value={url}
                onChange={setUrl}
                placeholder="https://example.com"
                autoFocus
            />
        </InsertDialog>
    );
}
