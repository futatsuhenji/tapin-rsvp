// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useState } from 'react';

import { sendReminder } from '../actions';
import type { ReminderStatus } from '../actions';
import RefreshButton from '@/components/refreshButton';
import SendingNotice from '@/components/sendingNotice';
import { Button } from '@/components/ui/button';
import { Card, Fact, Facts } from '@/components/ui/card';
import { Field, Textarea } from '@/components/ui/form';
import { Alert } from '@/components/ui/message';
import { formatDateTime } from '@/utils/dateTime';

/** リマインドの送信対象の確認と送信 */
export default function ReminderForm({ groupId, eventId, status }: {
    groupId: string;
    eventId: string;
    status: ReminderStatus;
}) {
    const [message, setMessage] = useState('');
    const [isSending, setIsSending] = useState(false);
    const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);

    const handleSend = async () => {
        if (!globalThis.confirm(`未回答の${status.targets}名にリマインドを送信しますか？`)) return;
        setIsSending(true);
        setResult(null);
        try {
            const response = await sendReminder(groupId, eventId, message.trim() || undefined);
            setResult({ ok: response.ok, message: response.ok ? response.data.message : response.message });
            if (response.ok) setMessage('');
        } catch (e) {
            console.error(e);
            setResult({ ok: false, message: '送信中にエラーが発生しました' });
        } finally {
            setIsSending(false);
        }
    };

    const canSend = !status.unavailableReason && status.targets > 0 && !isSending;
    const sendLabel = status.targets > 0 ? `${status.targets} 名にリマインドを送信` : '送信対象がいません';

    return (
        <>
            {status.unavailableReason && (
                <Alert tone="warn">{status.unavailableReason}ため、リマインドを送信できません。</Alert>
            )}

            <Card as="section" aria-label="リマインドの送信">
                <Facts className="sm:grid-cols-2">
                    <Fact label="送信対象（未回答）" value={`${status.targets} 名`} className="text-2xl">
                        <RefreshButton size="xs" className="-ml-2.5" disabled={isSending}>最新の人数に更新</RefreshButton>
                    </Fact>
                    <Fact label="回答期限" value={formatDateTime(status.registrationEndsAt, '未設定')} />
                </Facts>

                <Field label="追加メッセージ（任意）" className="mt-6">
                    <Textarea
                        value={message}
                        onChange={(event) => setMessage(event.target.value)}
                        rows={5}
                        maxLength={2000}
                        disabled={isSending || Boolean(status.unavailableReason)}
                        placeholder="例: 会場の準備のため、今週中のご回答にご協力ください。"
                    />
                </Field>

                {result && (
                    <Alert tone={result.ok ? 'success' : 'error'} role="status" className="mt-4">{result.message}</Alert>
                )}

                {isSending && <SendingNotice className="mt-4" />}
                <Button className="mt-6" onClick={() => void handleSend()} disabled={!canSend}>
                    {isSending ? '送信中…' : sendLabel}
                </Button>
            </Card>
        </>
    );
}
