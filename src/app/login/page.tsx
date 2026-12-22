// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { FormEvent, Suspense, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { startAuthentication } from '@simplewebauthn/browser';

import { getPasskeyLoginOptions, loginWithEmailOtp, loginWithPasskey, requestEmailVerification } from './actions';
import { Page, PageHeader } from '@/components/page';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Field, Input } from '@/components/ui/form';
import { Alert, Message } from '@/components/ui/message';

function LoginContent() {
    const searchParameters = useSearchParams();
    const redirectUrl = useMemo(
        () => searchParameters.get('redirectUrl') ?? searchParameters.get('redirect') ?? '/mypage',
        [searchParameters],
    );

    const [email, setEmail] = useState('');
    const [status, setStatus] = useState<'idle' | 'loading' | 'success' | 'error'>('idle');
    const [message, setMessage] = useState<string>('');

    const [code, setCode] = useState('');
    const [codeStatus, setCodeStatus] = useState<'idle' | 'verifying' | 'error'>('idle');
    const [codeMessage, setCodeMessage] = useState('');

    const [passkeyStatus, setPasskeyStatus] = useState<'idle' | 'loading' | 'error'>('idle');
    const [passkeyMessage, setPasskeyMessage] = useState('');

    const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        const trimmedEmail = email.trim();
        if (!trimmedEmail) {
            setStatus('error');
            setMessage('メールアドレスを入力してください。');
            return;
        }
        setStatus('loading');
        setMessage('');
        try {
            const result = await requestEmailVerification(trimmedEmail, redirectUrl);
            if (result.ok) {
                setStatus('success');
                setMessage('メールを送信しました。メール内のリンクを開くか、記載された確認コードを入力してください。');
                setCode('');
                setCodeStatus('idle');
                setCodeMessage('');
            } else {
                setStatus('error');
                setMessage(result.message);
            }
        } catch (e) {
            console.error(e);
            setStatus('error');
            setMessage('通信に失敗しました。ネットワーク環境をご確認ください。');
        }
    };

    const onSubmitCode = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        const trimmedCode = code.trim();
        if (!/^\d{6}$/.test(trimmedCode)) {
            setCodeStatus('error');
            setCodeMessage('6桁の確認コードを入力してください。');
            return;
        }
        setCodeStatus('verifying');
        setCodeMessage('');
        try {
            const result = await loginWithEmailOtp(email.trim(), trimmedCode, redirectUrl);
            if (result.ok) {
                globalThis.location.assign(result.data.redirectUrl);
                return;
            }
            setCodeStatus('error');
            setCodeMessage(result.message);
        } catch (e) {
            console.error(e);
            setCodeStatus('error');
            setCodeMessage('通信に失敗しました。ネットワーク環境をご確認ください。');
        }
    };

    const onPasskeyLogin = async () => {
        setPasskeyStatus('loading');
        setPasskeyMessage('');
        try {
            const options = await getPasskeyLoginOptions();
            if (!options.ok) {
                setPasskeyStatus('error');
                setPasskeyMessage(options.message);
                return;
            }
            const credential = await startAuthentication({ optionsJSON: options.data });
            const result = await loginWithPasskey(credential, redirectUrl);
            if (result.ok) {
                globalThis.location.assign(result.data.redirectUrl);
                return;
            }
            setPasskeyStatus('error');
            setPasskeyMessage(result.message);
        } catch (e) {
            console.error(e);
            setPasskeyStatus('error');
            setPasskeyMessage('パスキーでの認証がキャンセルされたか、失敗しました。');
        }
    };

    return (
        <Page width="3xl" className="space-y-8">
            <PageHeader
                label="ログイン"
                title="パスワードなしでログイン"
                description={(
                    <p>
                        入力したメールアドレス宛に、5分間有効なログインリンクと確認コードを送ります。
                        登録済みのパスキーでもログインできます。
                    </p>
                )}
            />

            <div className="grid gap-6 md:grid-cols-[1.1fr_0.9fr]">
                <Card className="space-y-4">
                    <form className="space-y-4" onSubmit={onSubmit}>
                        <Field label="メールアドレス">
                            <Input
                                type="email"
                                autoComplete="email webauthn"
                                required
                                value={email}
                                onChange={(event) => setEmail(event.target.value)}
                                placeholder="you@example.com"
                            />
                        </Field>
                        <Button type="submit" disabled={status === 'loading'} className="w-full">
                            {status === 'loading' ? '送信中...' : 'ログインメールを送信'}
                        </Button>
                    </form>
                    {message && <Alert tone={status === 'success' ? 'success' : 'error'}>{message}</Alert>}
                    {status === 'success' && (
                        <form className="space-y-2" onSubmit={onSubmitCode}>
                            <div className="flex items-end gap-2">
                                <Field label="確認コード" className="flex-1">
                                    <Input
                                        type="text"
                                        inputMode="numeric"
                                        autoComplete="one-time-code"
                                        maxLength={6}
                                        value={code}
                                        onChange={(event) => setCode(event.target.value.replaceAll(/\D/g, ''))}
                                        className="text-center text-lg tracking-[0.4em]"
                                        placeholder="000000"
                                    />
                                </Field>
                                <Button type="submit" disabled={codeStatus === 'verifying'} className="shrink-0 py-3">
                                    {codeStatus === 'verifying' ? '確認中...' : 'ログイン'}
                                </Button>
                            </div>
                            {codeMessage && <Message tone="error">{codeMessage}</Message>}
                        </form>
                    )}
                    <p className="text-xs text-gray-500">
                        メールが届かない場合は迷惑メールフォルダをご確認ください。5分経過後に再送できます。
                    </p>

                    <div className="flex items-center gap-3 text-xs text-gray-400">
                        <span className="h-px flex-1 bg-gray-200" />
                        または
                        <span className="h-px flex-1 bg-gray-200" />
                    </div>
                    <Button
                        variant="secondary"
                        onClick={() => void onPasskeyLogin()}
                        disabled={passkeyStatus === 'loading'}
                        className="w-full"
                    >
                        {passkeyStatus === 'loading' ? '認証中...' : 'パスキーでログイン'}
                    </Button>
                    {passkeyMessage && <Message tone="error">{passkeyMessage}</Message>}
                </Card>

                <Card className="space-y-3">
                    <h2 className="text-base font-semibold text-gray-900">使い方のヒント</h2>
                    <ul className="space-y-2 text-sm text-gray-700 list-disc list-inside">
                        <li>届いたリンクをクリックするか、確認コードを入力するとログインします。</li>
                        <li>リンクと確認コードは5分間有効です。期限切れの場合は再送してください。</li>
                        <li>パスキーはログイン後に設定ページから登録できます。</li>
                        <li>ログイン後は元のページ（指定がなければマイページ）へ移動します。</li>
                    </ul>
                </Card>
            </div>
        </Page>
    );
}

export default function LoginPage() {
    return (
        <Suspense fallback={<div className="min-h-screen bg-gray-50" />}>
            <LoginContent />
        </Suspense>
    );
}
