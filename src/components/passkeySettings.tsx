// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useEffect, useState } from 'react';
import { browserSupportsWebAuthn, startRegistration } from '@simplewebauthn/browser';

import {
    deletePasskey,
    getPasskeyRegistrationOptions,
    registerPasskey,
} from '@/app/settings/actions';
import { useDialogs } from '@/components/dialogProvider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { Message } from '@/components/ui/message';
import { formatDateTime } from '@/utils/dateTime';

import type { PasskeyItem } from '@/app/settings/actions';

export default function PasskeySettings({ passkeys }: { passkeys: readonly PasskeyItem[] }) {
    const { confirm } = useDialogs();
    const [isBusy, setIsBusy] = useState(false);
    const [supported, setSupported] = useState(true);
    const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

    useEffect(() => {
        setSupported(browserSupportsWebAuthn());
    }, []);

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
        } catch (e) {
            console.error(e);
            setMessage({ ok: false, text: 'パスキーの登録がキャンセルされたか、失敗しました' });
        } finally {
            setIsBusy(false);
        }
    };

    const handleDelete = async (id: string) => {
        const confirmed = await confirm({
            title: 'このパスキーを削除しますか？',
            message: '削除したパスキーではログインできなくなります。',
            confirmLabel: '削除',
            isDanger: true,
        });
        if (!confirmed) return;
        setIsBusy(true);
        setMessage(null);
        try {
            const result = await deletePasskey(id);
            if (!result.ok) throw new Error(result.message);
            setMessage({ ok: true, text: 'パスキーを削除しました' });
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
                <Button variant="secondary" onClick={() => void handleRegister()} disabled={!supported || isBusy} className="shrink-0">
                    パスキーを登録
                </Button>
            </CardHeader>

            {!supported && <Message tone="warn">このブラウザはパスキーに対応していません。</Message>}
            {message && <Message tone={message.ok ? 'success' : 'error'}>{message.text}</Message>}

            {passkeys.length === 0 ? (
                <Message tone="muted">登録済みのパスキーはありません。</Message>
            ) : (
                <ul className="divide-y border-t">
                    {passkeys.map((passkey) => (
                        <li key={passkey.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                            <div>
                                <p className="text-sm font-bold">
                                    パスキー（{formatDateTime(passkey.createdAt)} 登録）
                                    {passkey.backedUp && <Badge tone="blue" className="ml-2">同期済み</Badge>}
                                </p>
                                <p className="text-xs text-muted-foreground">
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
