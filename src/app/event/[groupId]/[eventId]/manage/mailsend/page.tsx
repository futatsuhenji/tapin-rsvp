'use client';

import { useMemo, useState } from 'react';
import { useParams } from 'next/navigation';
import { Page, PageHeader } from '@/components/page';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Field, Input, Select, Textarea } from '@/components/ui/form';
import { Alert } from '@/components/ui/message';

import { sendMemberMail } from './actions';

import type { FormEvent } from 'react';

type RecipientType = 'all' | 'going' | 'went';

const RECIPIENT_LABELS: Record<RecipientType, string> = {
    all: '参加者全員',
    going: '参加予定の人',
    went: '参加した人',
};

export default function MailSendManagePage() {
    const { groupId, eventId } = useParams<{ groupId: string; eventId: string }>();
    const [recipientType, setRecipientType] = useState<RecipientType>('all');
    const [title, setTitle] = useState('');
    const [content, setContent] = useState('');
    const [isSending, setIsSending] = useState(false);
    const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);

    const targetPayload = useMemo(() => {
        if (recipientType === 'going') return 'planned' as const;
        if (recipientType === 'went') return 'attended' as const;
        return 'all' as const;
    }, [recipientType]);

    const handleSend = async (event: FormEvent) => {
        event.preventDefault();
        if (!title.trim() || !content.trim()) {
            setResult({ ok: false, message: '件名と本文を入力してください' });
            return;
        }

        if (!groupId || !eventId) {
            setResult({ ok: false, message: 'イベント情報の取得に失敗しました' });
            return;
        }

        if (!globalThis.confirm(`「${RECIPIENT_LABELS[recipientType]}」にメールを送信しますか？`)) return;

        setIsSending(true);
        setResult(null);
        try {
            const sendResult = await sendMemberMail(groupId, eventId, title, content, targetPayload);
            if (!sendResult.ok) {
                setResult({ ok: false, message: sendResult.message });
                return;
            }

            const { failed, undeliverable } = sendResult.data;
            const undeliverableNotice = undeliverable > 0
                ? `（うち${undeliverable}件は宛先不明などによる不達。管理ダッシュボードで確認してください）`
                : '';
            setResult({
                ok: true,
                message: failed > 0
                    ? `メールを送信しました（${failed}件は送信に失敗しました${undeliverableNotice}）`
                    : 'メールを送信しました',
            });
            setContent('');
        } catch (e) {
            console.error('Failed to send mail', e);
            setResult({ ok: false, message: '送信中にエラーが発生しました' });
        } finally {
            setIsSending(false);
        }
    };

    return (
        <Page width="3xl" className="space-y-6">
            <PageHeader title="お知らせメール" description="参加者に、案内やお礼などのメールを送ります。" />
            <Card>
                <form onSubmit={handleSend} className="space-y-5">
                    <Field label="送信先">
                        <Select
                            value={recipientType}
                            onChange={(event) => setRecipientType(event.target.value as RecipientType)}
                            disabled={isSending}
                            className="sm:w-64"
                        >
                            {(Object.keys(RECIPIENT_LABELS) as RecipientType[]).map((type) => (
                                <option key={type} value={type}>{RECIPIENT_LABELS[type]}</option>
                            ))}
                        </Select>
                    </Field>
                    <Field label="件名" required>
                        <Input
                            value={title}
                            onChange={(event) => setTitle(event.target.value)}
                            placeholder="例: 当日の持ち物について"
                            disabled={isSending}
                        />
                    </Field>
                    <Field label="本文" required>
                        <Textarea
                            value={content}
                            onChange={(event) => setContent(event.target.value)}
                            rows={12}
                            disabled={isSending}
                        />
                    </Field>
                    {result && <Alert tone={result.ok ? 'success' : 'error'} role="status">{result.message}</Alert>}
                    <Button type="submit" disabled={isSending}>{isSending ? '送信中…' : 'メールを送信'}</Button>
                </form>
            </Card>
        </Page>
    );
}
