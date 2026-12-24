// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useState } from 'react';

import { sendSurveyInvitation } from '../actions';
import { useDialogs } from '@/components/dialogProvider';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { Checkbox, Field, Select, Textarea } from '@/components/ui/form';
import { Alert } from '@/components/ui/message';

import type { SurveyAudience } from '@/utils/survey';

const AUDIENCE_LABELS: Record<SurveyAudience, string> = {
    all: '参加者全員',
    attending: '出席と回答した人（遅刻・早退を含む）',
};

/** アンケートの案内メールの送信 */
export default function SurveyMailForm({ groupId, eventId, surveyId, counts }: {
    groupId: string;
    eventId: string;
    surveyId: string;
    /** 送信対象の範囲ごとの人数 */
    counts: Record<SurveyAudience, { total: number; unanswered: number }>;
}) {
    const { confirm } = useDialogs();
    const [audience, setAudience] = useState<SurveyAudience>('all');
    const [unansweredOnly, setUnansweredOnly] = useState(true);
    const [message, setMessage] = useState('');
    const [isSending, setIsSending] = useState(false);
    const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);

    const count = counts[audience][unansweredOnly ? 'unanswered' : 'total'];
    const sendLabel = count > 0 ? `${count} 名に案内メールを送信` : '送信対象がいません';

    const handleSend = async () => {
        const confirmed = await confirm({
            title: `${count}名に案内メールを送信しますか？`,
            confirmLabel: '送信',
        });
        if (!confirmed) return;
        setIsSending(true);
        setResult(null);
        try {
            const response = await sendSurveyInvitation(groupId, eventId, surveyId, {
                audience,
                unansweredOnly,
                message: message.trim() || undefined,
            });
            if (response.ok) {
                const { sent, failed, undeliverable } = response.data;
                const failureNotice = failed > 0 ? `（${failed}件は送信に失敗しました。うち宛先不明などの不達: ${undeliverable}件）` : '';
                setResult({ ok: true, message: `${sent}名に案内メールを送信しました${failureNotice}` });
                setMessage('');
            } else {
                setResult({ ok: false, message: response.message });
            }
        } catch (e) {
            console.error(e);
            setResult({ ok: false, message: '送信中にエラーが発生しました' });
        }
        setIsSending(false);
    };

    return (
        <Card as="section" className="space-y-5">
            <CardHeader title="案内メール" description="ログインせずに回答できる、参加者ごとのリンクを送ります。" />
            <Field label="送信先">
                <Select
                    value={audience}
                    onChange={(event) => setAudience(event.target.value as SurveyAudience)}
                    disabled={isSending}
                    className="sm:w-80"
                >
                    {(Object.keys(AUDIENCE_LABELS) as SurveyAudience[]).map((value) => (
                        <option key={value} value={value}>{AUDIENCE_LABELS[value]}</option>
                    ))}
                </Select>
            </Field>
            <Checkbox
                checked={unansweredOnly}
                onChange={(event) => setUnansweredOnly(event.target.checked)}
                disabled={isSending}
            >
                アンケートに未回答の人だけに送る
            </Checkbox>
            <Field label="追加メッセージ（任意）">
                <Textarea
                    value={message}
                    onChange={(event) => setMessage(event.target.value)}
                    rows={3}
                    maxLength={2000}
                    disabled={isSending}
                />
            </Field>
            {result && <Alert tone={result.ok ? 'success' : 'error'} role="status">{result.message}</Alert>}
            <Button onClick={() => void handleSend()} disabled={isSending || count === 0}>
                {isSending ? '送信中…' : sendLabel}
            </Button>
        </Card>
    );
}
