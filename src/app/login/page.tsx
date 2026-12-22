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

    const sendLabel = status === 'success' ? 'メールを再送' : 'ログインメールを送る';

    return (
        <Page width="md" className="space-y-6 sm:pt-14">
            <PageHeader
                title="ログイン"
                description="メールアドレスに届くリンクか確認コードでログインします。パスワードは要りません。"
            />

            <Card>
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
                    <Button
                        type="submit"
                        variant={status === 'success' ? 'secondary' : 'primary'}
                        disabled={status === 'loading'}
                        className="w-full"
                    >
                        {status === 'loading' ? '送信中…' : sendLabel}
                    </Button>
                </form>
                {message && (
                    <Alert tone={status === 'success' ? 'success' : 'error'} role="status" className="mt-4">{message}</Alert>
                )}
                {status === 'success' && (
                    <form className="mt-5" onSubmit={onSubmitCode}>
                        <Field label="確認コード（6桁）">
                            <Input
                                type="text"
                                inputMode="numeric"
                                autoComplete="one-time-code"
                                maxLength={6}
                                value={code}
                                onChange={(event) => setCode(event.target.value.replaceAll(/\D/g, ''))}
                                className="text-center text-2xl tracking-[0.4em] tabular-nums sm:text-2xl"
                                autoFocus
                            />
                        </Field>
                        <Button type="submit" disabled={codeStatus === 'verifying'} className="mt-4 w-full">
                            {codeStatus === 'verifying' ? '確認中…' : 'ログイン'}
                        </Button>
                        {codeMessage && <Message tone="error" className="mt-2">{codeMessage}</Message>}
                        <Message tone="muted" className="mt-4">
                            リンクと確認コードは5分間有効です。届かない場合は、迷惑メールフォルダも確認してください。
                        </Message>
                    </form>
                )}

                <div className="mt-6 border-t pt-6">
                    <Button
                        variant="secondary"
                        onClick={() => void onPasskeyLogin()}
                        disabled={passkeyStatus === 'loading'}
                        className="w-full"
                    >
                        {passkeyStatus === 'loading' ? '認証中…' : 'パスキーでログイン'}
                    </Button>
                    {passkeyMessage && <Message tone="error" className="mt-2">{passkeyMessage}</Message>}
                    <Message tone="muted" className="mt-3">パスキーは、ログイン後に「設定」から登録できます。</Message>
                </div>
            </Card>
        </Page>
    );
}

export default function LoginPage() {
    return (
        <Suspense>
            <LoginContent />
        </Suspense>
    );
}
