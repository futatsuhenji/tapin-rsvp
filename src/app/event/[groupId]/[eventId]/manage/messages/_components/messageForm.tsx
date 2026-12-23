// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useState } from 'react';

import { sendMessage } from '../actions';
import { Button } from '@/components/ui/button';
import { Field, Input, Textarea } from '@/components/ui/form';
import { Alert } from '@/components/ui/message';

import type { FormEvent } from 'react';

/** 参加者へのメッセージの作成フォーム */
export default function MessageForm({ groupId, eventId, userId, userName, initialTitle }: {
    groupId: string;
    eventId: string;
    userId: string;
    userName: string;
    /** 件名の初期値 */
    initialTitle: string;
}) {
    const [title, setTitle] = useState(initialTitle);
    const [content, setContent] = useState('');
    const [isSending, setIsSending] = useState(false);
    const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);

    const handleSubmit = async (event: FormEvent) => {
        event.preventDefault();
        setIsSending(true);
        setResult(null);
        try {
            const sendResult = await sendMessage(groupId, eventId, userId, title, content);
            if (sendResult.ok) setContent('');
            setResult(sendResult.ok
                ? { ok: true, message: `${userName} さんに送信しました` }
                : { ok: false, message: sendResult.message });
        } catch (e) {
            console.error('Failed to send message', e);
            setResult({ ok: false, message: '送信中にエラーが発生しました' });
        } finally {
            setIsSending(false);
        }
    };

    return (
        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
            <Field label="件名" required>
                <Input
                    value={title}
                    onChange={(event) => setTitle(event.target.value)}
                    maxLength={200}
                    required
                    disabled={isSending}
                />
            </Field>
            <Field label="本文" required>
                <Textarea
                    value={content}
                    onChange={(event) => setContent(event.target.value)}
                    rows={6}
                    maxLength={20_000}
                    required
                    disabled={isSending}
                />
            </Field>
            {result && <Alert tone={result.ok ? 'success' : 'error'} role="status">{result.message}</Alert>}
            <Button type="submit" disabled={isSending}>{isSending ? '送信中…' : '送信'}</Button>
        </form>
    );
}
