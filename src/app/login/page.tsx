// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { FormEvent, Suspense, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { startAuthentication } from '@simplewebauthn/browser';

import { getPasskeyLoginOptions, loginWithEmailOtp, loginWithPasskey, requestEmailVerification } from './actions';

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
        <div className="min-h-screen bg-gray-50">
            <div className="mx-auto max-w-3xl px-4 py-12 space-y-8">
                <header className="space-y-2">
                    <p className="text-sm text-gray-500">ログイン</p>
                    <h1 className="text-3xl font-semibold text-gray-900">パスワードなしでログイン</h1>
                    <p className="text-sm text-gray-600">
                        入力したメールアドレス宛に、5分間有効なログインリンクと確認コードを送ります。
                        登録済みのパスキーでもログインできます。
                    </p>
                </header>

                <div className="grid gap-6 md:grid-cols-[1.1fr_0.9fr]">
                    <div className="space-y-4 rounded-lg border border-gray-200 bg-white p-6 shadow-sm">
                        <form className="space-y-4" onSubmit={onSubmit}>
                            <div>
                                <label className="block text-sm font-medium text-gray-700" htmlFor="email">メールアドレス</label>
                                <input
                                    id="email"
                                    type="email"
                                    autoComplete="email webauthn"
                                    required
                                    value={email}
                                    onChange={(event) => setEmail(event.target.value)}
                                    className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-gray-900 shadow-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                                    placeholder="you@example.com"
                                />
                            </div>
                            <button
                                type="submit"
                                disabled={status === 'loading'}
                                className="inline-flex w-full items-center justify-center rounded-md bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-200 disabled:cursor-not-allowed disabled:opacity-60"
                            >
                                {status === 'loading' ? '送信中...' : 'ログインメールを送信'}
                            </button>
                        </form>
                        {message && (
                            <div
                                className={`rounded-md border px-3 py-2 text-sm ${status === 'success' ? 'border-green-200 bg-green-50 text-green-800' : 'border-red-200 bg-red-50 text-red-800'}`}
                            >
                                {message}
                            </div>
                        )}
                        {status === 'success' && (
                            <form className="space-y-2" onSubmit={onSubmitCode}>
                                <label className="block text-sm font-medium text-gray-700" htmlFor="code">確認コード</label>
                                <div className="flex gap-2">
                                    <input
                                        id="code"
                                        type="text"
                                        inputMode="numeric"
                                        autoComplete="one-time-code"
                                        maxLength={6}
                                        value={code}
                                        onChange={(event) => setCode(event.target.value.replaceAll(/\D/g, ''))}
                                        className={[
                                            'w-full rounded-md border border-gray-300 px-3 py-2 text-center text-lg',
                                            'tracking-[0.4em] text-gray-900 shadow-sm',
                                            'focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500',
                                        ].join(' ')}
                                        placeholder="000000"
                                    />
                                    <button
                                        type="submit"
                                        disabled={codeStatus === 'verifying'}
                                        className={[
                                            'shrink-0 rounded-md bg-blue-600 px-4 py-2',
                                            'text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700',
                                            'disabled:cursor-not-allowed disabled:opacity-60',
                                        ].join(' ')}
                                    >
                                        {codeStatus === 'verifying' ? '確認中...' : 'ログイン'}
                                    </button>
                                </div>
                                {codeMessage && <p className="text-sm text-red-600">{codeMessage}</p>}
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
                        <button
                            type="button"
                            onClick={() => void onPasskeyLogin()}
                            disabled={passkeyStatus === 'loading'}
                            className={[
                                'inline-flex w-full items-center justify-center rounded-md',
                                'border border-gray-300 bg-white px-4 py-2 text-sm font-semibold text-gray-800',
                                'shadow-sm transition hover:border-gray-400',
                                'disabled:cursor-not-allowed disabled:opacity-60',
                            ].join(' ')}
                        >
                            {passkeyStatus === 'loading' ? '認証中...' : 'パスキーでログイン'}
                        </button>
                        {passkeyMessage && <p className="text-sm text-red-600">{passkeyMessage}</p>}
                    </div>

                    <div className="space-y-3 rounded-lg border border-gray-200 bg-white p-6 shadow-sm">
                        <h2 className="text-base font-semibold text-gray-900">使い方のヒント</h2>
                        <ul className="space-y-2 text-sm text-gray-700 list-disc list-inside">
                            <li>届いたリンクをクリックするか、確認コードを入力するとログインします。</li>
                            <li>リンクと確認コードは5分間有効です。期限切れの場合は再送してください。</li>
                            <li>パスキーはログイン後に設定ページから登録できます。</li>
                            <li>ログイン後は元のページ（指定がなければマイページ）へ移動します。</li>
                        </ul>
                    </div>
                </div>
            </div>
        </div>
    );
}

export default function LoginPage() {
    return (
        <Suspense fallback={<div className="min-h-screen bg-gray-50" />}>
            <LoginContent />
        </Suspense>
    );
}
