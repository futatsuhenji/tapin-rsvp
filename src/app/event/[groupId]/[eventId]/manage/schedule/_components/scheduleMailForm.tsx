// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useState } from 'react';

import { sendScheduleMail } from '../actions';
import { useDialogs } from '@/components/dialogProvider';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { Checkbox, Field, Textarea } from '@/components/ui/form';
import { Alert } from '@/components/ui/message';

import type { ScheduleMailKind } from '../actions';

const MAIL_KINDS: Record<ScheduleMailKind, { title: string; description: string; name: string }> = {
    invitation: {
        title: '案内メール',
        description: 'ログインせずに回答できる、参加者ごとのリンクを送ります。',
        name: '案内メール',
    },
    decision: {
        title: '確定した日程のお知らせ',
        description: '確定した日程を、参加者全員にメールで知らせます。招待メールとは別のメールです。必要なときに送ってください。',
        name: 'お知らせのメール',
    },
};

/** 日程調整の案内メール、または確定した日程を知らせるメールの送信 */
export default function ScheduleMailForm({ groupId, eventId, surveyId, kind, total, unanswered }: {
    groupId: string;
    eventId: string;
    surveyId: string;
    kind: ScheduleMailKind;
    /** 参加者の人数 */
    total: number;
    /** 未回答の候補日がある参加者の人数 */
    unanswered: number;
}) {
    const { confirm } = useDialogs();
    const [unansweredOnly, setUnansweredOnly] = useState(true);
    const [message, setMessage] = useState('');
    const [isSending, setIsSending] = useState(false);
    const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);

    const { title, description, name } = MAIL_KINDS[kind];
    const count = kind === 'invitation' && unansweredOnly ? unanswered : total;
    const sendLabel = count > 0 ? `${count} 名に${name}を送信` : '送信対象がいません';

    const handleSend = async () => {
        const confirmed = await confirm({
            title: `${count}名に${name}を送信しますか？`,
            confirmLabel: '送信',
        });
        if (!confirmed) return;
        setIsSending(true);
        setResult(null);
        try {
            const response = await sendScheduleMail(groupId, eventId, surveyId, {
                kind,
                unansweredOnly,
                message: message.trim() || undefined,
            });
            if (response.ok) {
                const { sent, failed, undeliverable } = response.data;
                const failureNotice = failed > 0 ? `（${failed}件は送信に失敗しました。うち宛先不明などの不達: ${undeliverable}件）` : '';
                setResult({ ok: true, message: `${sent}名に${name}を送信しました${failureNotice}` });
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
            <CardHeader title={title} description={description} />
            {kind === 'invitation' && (
                <Checkbox
                    checked={unansweredOnly}
                    onChange={(event) => setUnansweredOnly(event.target.checked)}
                    disabled={isSending}
                >
                    未回答の人だけに送る（回答した後に追加された候補日に、まだ回答していない人を含みます）
                </Checkbox>
            )}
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
            <Button
                variant={kind === 'invitation' ? 'primary' : 'secondary'}
                onClick={() => void handleSend()}
                disabled={isSending || count === 0}
            >
                {isSending ? '送信中…' : sendLabel}
            </Button>
        </Card>
    );
}
