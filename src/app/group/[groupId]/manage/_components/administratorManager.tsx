// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useState } from 'react';

import { addAdministrator, removeAdministrator, updateAdministratorRole } from '../actions';
import { AdministratorRoleGuide, AdministratorRoleSelect } from '@/components/administratorRole';
import { useDialogs } from '@/components/dialogProvider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { Field, Input } from '@/components/ui/form';
import { Message } from '@/components/ui/message';
import { AdministratorRole } from '@/db/enums';
import { ADMINISTRATOR_ROLE_LABELS } from '@/utils/administratorRole';

import type { Administrator } from '../actions';
import type { SaveState } from '@/utils/uiState';
import type { FormEvent } from 'react';

/** グループ管理者の追加フォームと一覧 */
export default function AdministratorManager({ groupId, initialAdministrators }: {
    groupId: string;
    initialAdministrators: Administrator[];
}) {
    const { confirm } = useDialogs();
    const [administrators, setAdministrators] = useState(initialAdministrators);
    const [email, setEmail] = useState('');
    const [role, setRole] = useState<AdministratorRole>(AdministratorRole.VIEWER);
    const [saveState, setSaveState] = useState<SaveState>('idle');
    const [message, setMessage] = useState('');

    const handleAdd = async (event: FormEvent) => {
        event.preventDefault();
        if (!email.trim()) return;
        setSaveState('saving');
        try {
            const administrator = await addAdministrator(groupId, email.trim(), role);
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

    const handleRoleChange = async ({ id: userId, name }: Administrator, nextRole: AdministratorRole) => {
        setSaveState('saving');
        try {
            const result = await updateAdministratorRole(groupId, userId, nextRole);
            if (!result.ok) {
                setSaveState('error');
                setMessage(result.message);
                return;
            }
            setAdministrators((previous) => previous.map((administrator) => (
                administrator.id === userId ? { ...administrator, role: nextRole } : administrator
            )));
            setSaveState('saved');
            setMessage(`${name} さんを「${ADMINISTRATOR_ROLE_LABELS[nextRole]}」に変更しました`);
        } catch (e) {
            console.error(e);
            setSaveState('error');
            setMessage('役割を変更できませんでした');
        }
    };

    const handleRemove = async ({ id: userId, name }: Administrator) => {
        const confirmed = await confirm({
            title: `${name} さんをグループ管理者から外しますか？`,
            confirmLabel: '外す',
            isDanger: true,
        });
        if (!confirmed) return;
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
                    <Field label="役割" className="sm:w-36">
                        <AdministratorRoleSelect value={role} onChange={setRole} />
                    </Field>
                    <Button type="submit" disabled={saveState === 'saving'}>
                        {saveState === 'saving' ? '処理中…' : '追加'}
                    </Button>
                </form>
                <AdministratorRoleGuide className="mt-4" />
                <div role="status">
                    {saveState === 'saved' && <Message tone="success" className="mt-3">{message}</Message>}
                    {saveState === 'error' && <Message tone="error" className="mt-3">{message}</Message>}
                </div>
            </Card>

            <Card as="section">
                <CardHeader title={`現在の管理者（${administrators.length} 名）`} />
                <ul className="mt-3 divide-y">
                    {administrators.map((administrator) => (
                        <li
                            key={administrator.id}
                            className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3"
                        >
                            <div className="min-w-0">
                                <p className="font-bold wrap-anywhere">
                                    {administrator.name}
                                    {administrator.isOwner && <Badge className="ml-2">オーナー</Badge>}
                                </p>
                                <p className="text-sm text-muted-foreground wrap-anywhere">{administrator.email}</p>
                            </div>
                            {!administrator.isOwner && (
                                <div className="flex items-center gap-3">
                                    <AdministratorRoleSelect
                                        aria-label={`${administrator.name} さんの役割`}
                                        className="w-32"
                                        value={administrator.role}
                                        onChange={(nextRole) => void handleRoleChange(administrator, nextRole)}
                                        disabled={saveState === 'saving'}
                                    />
                                    <Button
                                        variant="danger"
                                        size="xs"
                                        aria-label={`${administrator.name} さんを管理者から外す`}
                                        onClick={() => void handleRemove(administrator)}
                                        disabled={saveState === 'saving'}
                                    >
                                        管理者から外す
                                    </Button>
                                </div>
                            )}
                        </li>
                    ))}
                </ul>
            </Card>
        </>
    );
}
