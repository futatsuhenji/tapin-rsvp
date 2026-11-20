// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useCallback, useEffect, useState } from 'react';
import { browserSupportsWebAuthn, startRegistration } from '@simplewebauthn/browser';

import {
    deletePasskey,
    getPasskeyRegistrationOptions,
    listPasskeys,
    registerPasskey,
} from '@/app/settings/actions';

import type { PasskeyItem } from '@/app/settings/actions';

function formatDateTime(value: string | null): string {
    if (!value) return '未使用';
    return new Intl.DateTimeFormat('ja-JP', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
    }).format(new Date(value));
}

export default function PasskeySettings() {
    const [passkeys, setPasskeys] = useState<PasskeyItem[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [isBusy, setIsBusy] = useState(false);
    const [supported, setSupported] = useState(true);
    const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

    const load = useCallback(async () => {
        try {
            const result = await listPasskeys();
            if (!result.ok) throw new Error(result.message);
            setPasskeys(result.data);
        } catch (e) {
            console.error(e);
            setMessage({ ok: false, text: 'パスキーの一覧を取得できませんでした' });
        } finally {
            setIsLoading(false);
        }
    }, []);

    useEffect(() => {
        setSupported(browserSupportsWebAuthn());
        void load();
    }, [load]);

    const handleRegister = async () => {
        setIsBusy(true);
        setMessage(null);
        try {
            const options = await getPasskeyRegistrationOptions();
            if (!options.ok) {
                setMessage({ ok: false, text: options.message });
                return;
            }
            const credential = await startRegistration({ optionsJSON: options.data });
            const result = await registerPasskey(credential);
            if (!result.ok) {
                setMessage({ ok: false, text: result.message });
                return;
            }
            setMessage({ ok: true, text: 'パスキーを登録しました。次回からパスキーでログインできます。' });
            await load();
        } catch (e) {
            console.error(e);
            setMessage({ ok: false, text: 'パスキーの登録がキャンセルされたか、失敗しました' });
        } finally {
            setIsBusy(false);
        }
    };

    const handleDelete = async (id: string) => {
        if (!globalThis.confirm('このパスキーを削除しますか？削除したパスキーではログインできなくなります。')) return;
        setIsBusy(true);
        setMessage(null);
        try {
            const result = await deletePasskey(id);
            if (!result.ok) throw new Error(result.message);
            setMessage({ ok: true, text: 'パスキーを削除しました' });
            await load();
        } catch (e) {
            console.error(e);
            setMessage({ ok: false, text: 'パスキーを削除できませんでした' });
        } finally {
            setIsBusy(false);
        }
    };

    return (
        <section className="rounded-lg border border-gray-200 bg-white p-6 shadow-sm space-y-4">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div>
                    <h2 className="text-lg font-semibold text-gray-900">パスキー</h2>
                    <p className="text-sm text-gray-600">
                        パスキーを登録すると、メールを使わずに指紋認証・顔認証・PINなどでログインできます。
                    </p>
                </div>
                <button
                    type="button"
                    onClick={() => void handleRegister()}
                    disabled={!supported || isBusy}
                    className={[
                        'inline-flex shrink-0 items-center justify-center rounded-md bg-blue-600 px-4 py-2',
                        'text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700',
                        'disabled:cursor-not-allowed disabled:opacity-60',
                    ].join(' ')}
                >
                    パスキーを登録
                </button>
            </div>

            {!supported && (
                <p className="text-sm text-amber-700">このブラウザはパスキーに対応していません。</p>
            )}
            {message && (
                <p className={`text-sm ${message.ok ? 'text-emerald-600' : 'text-red-600'}`}>{message.text}</p>
            )}

            {isLoading && <p className="text-sm text-gray-500">読込中…</p>}
            {!isLoading && passkeys.length === 0 && (
                <p className="text-sm text-gray-500">登録済みのパスキーはありません。</p>
            )}
            {!isLoading && passkeys.length > 0 && (
                <ul className="divide-y divide-gray-100 rounded-md border border-gray-200">
                    {passkeys.map((passkey) => (
                        <li key={passkey.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                            <div>
                                <p className="text-sm font-medium text-gray-900">
                                    パスキー（{formatDateTime(passkey.createdAt)} 登録）
                                    {passkey.backedUp && (
                                        <span className="ml-2 rounded-full bg-sky-100 px-2 py-0.5 text-xs text-sky-800">
                                            同期済み
                                        </span>
                                    )}
                                </p>
                                <p className="text-xs text-gray-500">最終使用: {formatDateTime(passkey.lastUsedAt)}</p>
                            </div>
                            <button
                                type="button"
                                onClick={() => void handleDelete(passkey.id)}
                                disabled={isBusy}
                                className={[
                                    'rounded-md border border-red-200 px-3 py-1 text-xs font-semibold text-red-700',
                                    'hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-60',
                                ].join(' ')}
                            >
                                削除
                            </button>
                        </li>
                    ))}
                </ul>
            )}
        </section>
    );
}
