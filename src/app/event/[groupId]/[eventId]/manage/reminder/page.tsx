// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';

import { getReminderStatus, sendReminder } from './actions';
import type { ReminderStatus } from './actions';
import { PageContainer, PageHeader, PageMessage } from '@/components/page';
import { Button } from '@/components/ui/button';
import { Card, StatCard } from '@/components/ui/card';
import { Field, Textarea } from '@/components/ui/form';
import { Alert, Message } from '@/components/ui/message';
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

    if (fetchState === 'loading' && !status) {
        return <PageMessage>読込中…</PageMessage>;
    }

    if (fetchState === 'error' || !status) {
        return <PageMessage>データ取得に失敗しました。</PageMessage>;
    }

    const canSend = !status.unavailableReason && status.targets > 0 && !isSending;

    return (
        <PageContainer width="3xl">
            <PageHeader className="mb-6" label="リマインド送信" title="未回答者へのリマインド" />

            <Card as="section" className="space-y-4">
                <p className="text-sm text-gray-700">
                    招待メールを送信済みで、まだ出欠を回答していない参加者に、
                    ワンクリックで回答できるボタン付きのリマインドメールを送信します。
                </p>
                <div className="grid gap-4 sm:grid-cols-2">
                    <StatCard label="送信対象（未回答）" value={`${status.targets} 名`} />
                    <StatCard
                        label="回答期限"
                        value={formatDateTime(status.registrationEndsAt, '未設定')}
                        valueClassName="text-lg"
                    />
                </div>

                {status.unavailableReason && (
                    <Alert tone="warn">{status.unavailableReason}ため、リマインドを送信できません。</Alert>
                )}

                <Field
                    label="追加メッセージ（任意）"
                    hint="リマインドメールには、イベント名・日時・場所・回答期限と、出席／欠席のボタンが記載されます。"
                >
                    <Textarea
                        value={message}
                        onChange={(event) => setMessage(event.target.value)}
                        rows={5}
                        maxLength={2000}
                        disabled={isSending}
                        placeholder="例: 会場の準備のため、今週中のご回答にご協力ください。"
                    />
                </Field>

                {result && <Message tone={result.ok ? 'success' : 'error'}>{result.message}</Message>}

                <div className="flex flex-wrap items-center gap-3">
                    <Button onClick={() => void handleSend()} disabled={!canSend}>
                        {isSending ? '送信中…' : 'リマインドを送信'}
                    </Button>
                    <Button variant="secondary" onClick={() => void load()} disabled={isSending}>
                        対象者数を更新
                    </Button>
                </div>
            </Card>
        </PageContainer>
    );
}
