// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';

import { getReminderStatus, sendReminder } from './actions';
import type { ReminderStatus } from './actions';
import { Page, PageHeader, PageMessage } from '@/components/page';
import { Button } from '@/components/ui/button';
import { Card, Fact, Facts } from '@/components/ui/card';
import { Field, Textarea } from '@/components/ui/form';
import { Alert } from '@/components/ui/message';
import { formatDateTime } from '@/utils/dateTime';

import type { FetchState } from '@/utils/uiState';

export default function ReminderPage() {
    const { groupId, eventId } = useParams<{ groupId: string; eventId: string }>();
    const [status, setStatus] = useState<ReminderStatus | null>(null);
    const [fetchState, setFetchState] = useState<FetchState>('loading');
    const [message, setMessage] = useState('');
    const [isSending, setIsSending] = useState(false);
    const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);

    const load = useCallback(async () => {
        if (!groupId || !eventId) return;
        setFetchState('loading');
        try {
            setStatus(await getReminderStatus(groupId, eventId));
            setFetchState('idle');
        } catch (e) {
            console.error(e);
            setFetchState('error');
        }
    }, [groupId, eventId]);

    useEffect(() => {
        void load();
    }, [load]);

    const handleSend = async () => {
        if (!groupId || !eventId || !status) return;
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

    if (!status) {
        return fetchState === 'error'
            ? <PageMessage onRetry={() => void load()}>リマインドの対象を取得できませんでした。</PageMessage>
            : <PageMessage>リマインドの対象を読み込んでいます…</PageMessage>;
    }

    const canSend = !status.unavailableReason && status.targets > 0 && !isSending;
    const sendLabel = status.targets > 0 ? `${status.targets} 名にリマインドを送信` : '送信対象がいません';

    return (
        <Page width="3xl" className="space-y-6">
            <PageHeader
                title="未回答者へのリマインド"
                description="招待メールを送信済みで、まだ回答していない参加者にメールを送ります。メールには、イベントの情報と出席・欠席の回答ボタンが入ります。"
            />

            {fetchState === 'error' && <Alert tone="error">最新の対象者数を取得できませんでした。</Alert>}
            {status.unavailableReason && (
                <Alert tone="warn">{status.unavailableReason}ため、リマインドを送信できません。</Alert>
            )}

            <Card as="section" aria-label="リマインドの送信">
                <Facts className="sm:grid-cols-2">
                    <Fact label="送信対象（未回答）" value={`${status.targets} 名`} className="text-2xl">
                        <Button
                            variant="ghost"
                            size="xs"
                            className="-ml-2.5"
                            onClick={() => void load()}
                            disabled={isSending || fetchState === 'loading'}
                        >
                            {fetchState === 'loading' ? '更新中…' : '最新の人数に更新'}
                        </Button>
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

                <Button className="mt-6" onClick={() => void handleSend()} disabled={!canSend}>
                    {isSending ? '送信中…' : sendLabel}
                </Button>
            </Card>
        </Page>
    );
}
