// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useMemo, useState } from 'react';
import { useParams, useSearchParams } from 'next/navigation';

import { requestRegistration } from './actions';
import { requestEmailVerification } from '@/app/login/actions';
import { Page, PageHeader } from '@/components/page';
import { Button, ButtonLink } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Field, Input } from '@/components/ui/form';
import { Alert, Message } from '@/components/ui/message';

type SubmitState = 'idle' | 'submitting' | 'done' | 'error';

const statusMessages: Record<string, { tone: 'success' | 'error'; text: string }> = {
    completed: { tone: 'success', text: '本登録が完了しました。イベントの参加者として登録されました。' },
    unauthorized: { tone: 'error', text: '認証情報を確認できませんでした。もう一度メールのリンクから実行してください。' },
    closed: { tone: 'error', text: 'このイベントの受付は終了しています。' },
    'token-invalid': { tone: 'error', text: '登録トークンが無効または期限切れです。再度お申し込みください。' },
    'token-mismatch': { tone: 'error', text: '登録情報の整合性チェックに失敗しました。再度お申し込みください。' },
    'email-mismatch': { tone: 'error', text: '認証したメールアドレスと申込メールアドレスが一致しません。' },
    'event-not-found': { tone: 'error', text: 'イベントが見つかりませんでした。' },
    failed: { tone: 'error', text: '本登録処理に失敗しました。時間をおいて再度お試しください。' },
};

export default function EventRegisterPage() {
    const { groupId, eventId } = useParams<{ groupId: string; eventId: string }>();
    const searchParameters = useSearchParams();

    const [name, setName] = useState('');
    const [email, setEmail] = useState('');
    const [submitState, setSubmitState] = useState<SubmitState>('idle');
    const [message, setMessage] = useState('');

    const status = searchParameters.get('status');
    const resultMessage = useMemo(() => {
        if (!status) return null;
        return statusMessages[status] ?? { tone: 'error' as const, text: '処理結果を判定できませんでした。' };
    }, [status]);
    const hideForm = resultMessage?.tone === 'success';

    const handleSubmit = async () => {
        if (!groupId || !eventId) return;
        if (!name.trim() || !email.trim()) {
            setSubmitState('error');
            setMessage('名前とメールアドレスを入力してください。');
            return;
        }

        setSubmitState('submitting');
        setMessage('');

        try {
            const requestResult = await requestRegistration(groupId, eventId, email.trim(), name.trim());
            if (!requestResult.ok) {
                setSubmitState('error');
                setMessage(requestResult.message);
                return;
            }

            const redirectUrl = `/api/events/${groupId}/${eventId}/register/complete?token=${encodeURIComponent(requestResult.data)}`;

            const verifyResult = await requestEmailVerification(email.trim(), redirectUrl);
            if (!verifyResult.ok) {
                setSubmitState('error');
                setMessage(verifyResult.message);
                return;
            }

            setSubmitState('done');
            setMessage('確認メールを送信しました。メール内URLを開くと本登録が完了します。');
        } catch (e) {
            console.error(e);
            setSubmitState('error');
            setMessage('通信エラーが発生しました。時間をおいて再試行してください。');
        }
    };

    return (
        <Page width="xl">
            <Card>
                <PageHeader
                    className="mb-6"
                    label="イベント参加登録"
                    title="新規会員登録"
                    description="名前とメールアドレスを入力し、確認メールから本登録を完了してください。"
                />

                {resultMessage && <Alert tone={resultMessage.tone} className="mb-4">{resultMessage.text}</Alert>}

                {hideForm ? (
                    <ButtonLink href={`/event/${groupId}/${eventId}`}>イベントページへ</ButtonLink>
                ) : (
                    <div className="space-y-4">
                        <Field label="名前">
                            <Input
                                type="text"
                                value={name}
                                onChange={(event) => setName(event.target.value)}
                                placeholder="例: 山田 太郎"
                            />
                        </Field>

                        <Field label="メールアドレス">
                            <Input
                                type="email"
                                value={email}
                                onChange={(event) => setEmail(event.target.value)}
                                placeholder="example@example.com"
                            />
                        </Field>

                        {message && <Message tone={submitState === 'error' ? 'error' : 'success'}>{message}</Message>}

                        <div className="flex flex-wrap items-center gap-3 pt-2">
                            <Button onClick={handleSubmit} disabled={submitState === 'submitting'}>
                                {submitState === 'submitting' ? '送信中…' : '登録する'}
                            </Button>
                            <ButtonLink href={`/event/${groupId}/${eventId}`}>イベントページへ戻る</ButtonLink>
                        </div>
                    </div>
                )}
            </Card>
        </Page>
    );
}
