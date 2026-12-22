'use client';

import { useMemo, useState } from 'react';
import { useParams } from 'next/navigation';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from '@/components/ui/dropdownMenu';
import { Button } from '@/components/ui/button';
import { Field, Input, Textarea } from '@/components/ui/form';
import { Message } from '@/components/ui/message';

import MailPageFrame from '../_components/mailPageFrame';
import { sendMemberMail } from './actions';

type RecipientType = 'all' | 'going' | 'went';

const RECIPIENT_LABELS: Record<RecipientType, string> = {
    all: 'すべての人',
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

    const handleSend = async () => {
        if (!title.trim() || !content.trim()) {
            setResult({ ok: false, message: '件名と本文を入力してください' });
            return;
        }

        if (!groupId || !eventId) {
            setResult({ ok: false, message: 'イベント情報の取得に失敗しました' });
            return;
        }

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
        <MailPageFrame title="メール送信">
            <div className="space-y-4">
                <Field as="div" label="送信先選択">
                    <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                            <Button variant="secondary">{RECIPIENT_LABELS[recipientType]}</Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                            {(Object.keys(RECIPIENT_LABELS) as RecipientType[]).map((type) => (
                                <DropdownMenuItem key={type} onClick={() => setRecipientType(type)}>
                                    {RECIPIENT_LABELS[type]}
                                </DropdownMenuItem>
                            ))}
                        </DropdownMenuContent>
                    </DropdownMenu>
                </Field>
                <Field label="件名">
                    <Input
                        value={title}
                        onChange={(event) => setTitle(event.target.value)}
                        placeholder="例）お知らせ"
                        disabled={isSending}
                    />
                </Field>
                <Field label="メール本文">
                    <Textarea
                        value={content}
                        onChange={(event) => setContent(event.target.value)}
                        rows={12}
                        placeholder="本文を入力してください"
                        disabled={isSending}
                    />
                </Field>
                {result && <Message tone={result.ok ? 'success' : 'error'}>{result.message}</Message>}
                <Button size="lg" onClick={handleSend} disabled={isSending}>
                    {isSending ? '送信中...' : 'メール送信'}
                </Button>
            </div>
        </MailPageFrame>
    );
}
