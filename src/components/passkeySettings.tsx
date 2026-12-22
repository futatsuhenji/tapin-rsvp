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
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { Message } from '@/components/ui/message';
import { formatDateTime } from '@/utils/dateTime';

import type { PasskeyItem } from '@/app/settings/actions';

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
        <Card as="section" className="space-y-4">
            <CardHeader
                title="パスキー"
                description="パスキーを登録すると、メールを使わずに指紋認証・顔認証・PINなどでログインできます。"
            >
                <Button onClick={() => void handleRegister()} disabled={!supported || isBusy} className="shrink-0">
                    パスキーを登録
                </Button>
            </CardHeader>

            {!supported && <Message tone="warn">このブラウザはパスキーに対応していません。</Message>}
            {message && <Message tone={message.ok ? 'success' : 'error'}>{message.text}</Message>}

            {isLoading && <Message tone="muted">読込中…</Message>}
            {!isLoading && passkeys.length === 0 && <Message tone="muted">登録済みのパスキーはありません。</Message>}
            {!isLoading && passkeys.length > 0 && (
                <ul className="divide-y divide-gray-100 rounded-md border border-gray-200">
                    {passkeys.map((passkey) => (
                        <li key={passkey.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                            <div>
                                <p className="text-sm font-medium text-gray-900">
                                    パスキー（{formatDateTime(passkey.createdAt)} 登録）
                                    {passkey.backedUp && <Badge tone="sky" className="ml-2">同期済み</Badge>}
                                </p>
                                <p className="text-xs text-gray-500">
                                    最終使用: {formatDateTime(passkey.lastUsedAt, '未使用')}
                                </p>
                            </div>
                            <Button
                                variant="danger"
                                size="xs"
                                onClick={() => void handleDelete(passkey.id)}
                                disabled={isBusy}
                            >
                                削除
                            </Button>
                        </li>
                    ))}
                </ul>
            )}
        </Card>
    );
}
