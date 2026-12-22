// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useState } from 'react';

import { addAdministrator, removeAdministrator } from '../actions';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { Field, Input } from '@/components/ui/form';
import { Message } from '@/components/ui/message';

import type { Administrator } from '../actions';
import type { SaveState } from '@/utils/uiState';
import type { FormEvent } from 'react';

/** グループ管理者の追加フォームと一覧 */
export default function AdministratorManager({ groupId, initialAdministrators }: {
    groupId: string;
    initialAdministrators: Administrator[];
}) {
    const [administrators, setAdministrators] = useState(initialAdministrators);
    const [email, setEmail] = useState('');
    const [saveState, setSaveState] = useState<SaveState>('idle');
    const [message, setMessage] = useState('');

    const handleAdd = async (event: FormEvent) => {
        event.preventDefault();
        if (!email.trim()) return;
        setSaveState('saving');
        try {
            const administrator = await addAdministrator(groupId, email.trim());
            setAdministrators((previous) => [...previous, administrator]);
            setEmail('');
            setSaveState('saved');
            setMessage(`${administrator.name} さんを追加しました`);
        } catch (e) {
            console.error(e);
            setSaveState('error');
            setMessage('追加できませんでした。Tap\'n出欠に登録済みのメールアドレスか確認してください。');
        }
    };

    const handleRemove = async ({ id: userId, name }: Administrator) => {
        if (!globalThis.confirm(`${name} さんをグループ管理者から外しますか？`)) return;
        setSaveState('saving');
        try {
            await removeAdministrator(groupId, userId);
            setAdministrators((previous) => previous.filter((administrator) => administrator.id !== userId));
            setSaveState('saved');
            setMessage(`${name} さんを管理者から外しました`);
        } catch (e) {
            console.error(e);
            setSaveState('error');
            setMessage('管理者から外せませんでした');
        }
    };

    return (
        <>
            <Card as="section">
                <CardHeader title="管理者を追加" description="Tap'n出欠を利用したことがある方のメールアドレスを入力してください。" />
                <form onSubmit={handleAdd} className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end">
                    <Field label="メールアドレス" className="flex-1">
                        <Input
                            type="email"
                            required
                            value={email}
                            onChange={(event) => setEmail(event.target.value)}
                            placeholder="user@example.com"
                        />
                    </Field>
                    <Button type="submit" disabled={saveState === 'saving'}>
                        {saveState === 'saving' ? '処理中…' : '管理者に追加'}
                    </Button>
                </form>
                <div role="status">
                    {saveState === 'saved' && <Message tone="success" className="mt-3">{message}</Message>}
                    {saveState === 'error' && <Message tone="error" className="mt-3">{message}</Message>}
                </div>
            </Card>

            <Card as="section">
                <CardHeader title={`現在の管理者（${administrators.length} 名）`} />
                <ul className="mt-3 divide-y">
                    {administrators.map((administrator) => (
                        <li key={administrator.id} className="flex items-center justify-between gap-4 py-3">
                            <div className="min-w-0">
                                <p className="font-bold wrap-anywhere">
                                    {administrator.name}
                                    {administrator.role === 'owner' && <Badge className="ml-2">オーナー</Badge>}
                                </p>
                                <p className="text-sm text-muted-foreground wrap-anywhere">{administrator.email}</p>
                            </div>
                            {administrator.role !== 'owner' && (
                                <Button
                                    variant="danger"
                                    size="xs"
                                    aria-label={`${administrator.name} さんを管理者から外す`}
                                    onClick={() => void handleRemove(administrator)}
                                    disabled={saveState === 'saving'}
                                >
                                    管理者から外す
                                </Button>
                            )}
                        </li>
                    ))}
                </ul>
            </Card>
        </>
    );
}
