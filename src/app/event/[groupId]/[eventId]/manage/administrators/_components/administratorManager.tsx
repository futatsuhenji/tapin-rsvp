// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useState } from 'react';

import {
    addAdministrator as addAdministratorAction,
    removeAdministrator as removeAdministratorAction,
    updateAdministratorRole as updateAdministratorRoleAction,
} from '../actions';
import { AdministratorRoleGuide, AdministratorRoleSelect } from '@/components/administratorRole';
import { useDialogs } from '@/components/dialogProvider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { Field, Input } from '@/components/ui/form';
import { Alert } from '@/components/ui/message';
import { AdministratorRole } from '@/db/enums';
import { ADMINISTRATOR_ROLE_LABELS } from '@/utils/administratorRole';
import { formatDateTime } from '@/utils/dateTime';

import type { Administrator } from '../actions';
import type { FormEvent } from 'react';

/** イベントの管理者の追加フォームと一覧 */
export default function AdministratorManager({ groupId, eventId, administrators }: {
    groupId: string;
    eventId: string;
    administrators: readonly Administrator[];
}) {
    const { confirm } = useDialogs();
    const [email, setEmail] = useState('');
    const [role, setRole] = useState<AdministratorRole>(AdministratorRole.VIEWER);
    const [isAdding, setIsAdding] = useState(false);
    const [message, setMessage] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [removingId, setRemovingId] = useState<string | null>(null);
    const [isChangingRole, setIsChangingRole] = useState(false);
    const busy = isAdding || isChangingRole || removingId !== null;

    const addAdministrator = async (event: FormEvent) => {
        event.preventDefault();
        if (!email.trim()) return;
        setMessage(null);
        setError(null);
        setIsAdding(true);
        try {
            const result = await addAdministratorAction(groupId, eventId, email.trim(), role);
            if (result.ok) {
                setEmail('');
                setMessage('管理者を追加しました。');
            } else {
                setError(result.message);
            }
        } catch (e) {
            console.error('Failed to add administrator', e);
            setError('追加に失敗しました。');
        } finally {
            setIsAdding(false);
        }
    };

    const changeRole = async ({ id: userId, name }: Administrator, nextRole: AdministratorRole) => {
        setIsChangingRole(true);
        setError(null);
        setMessage(null);
        try {
            const result = await updateAdministratorRoleAction(groupId, eventId, userId, nextRole);
            if (result.ok) {
                setMessage(`${name} さんを「${ADMINISTRATOR_ROLE_LABELS[nextRole]}」に変更しました。`);
            } else {
                setError(result.message);
            }
        } catch (e) {
            console.error('Failed to change administrator role', e);
            setError('役割の変更に失敗しました。');
        } finally {
            setIsChangingRole(false);
        }
    };

    const removeAdministrator = async ({ id: userId, name }: Administrator) => {
        const confirmed = await confirm({
            title: `${name} さんを管理者から外しますか？`,
            confirmLabel: '外す',
            isDanger: true,
        });
        if (!confirmed) return;
        setRemovingId(userId);
        setError(null);
        setMessage(null);
        try {
            const result = await removeAdministratorAction(groupId, eventId, userId);
            if (result.ok) {
                setMessage('管理者を削除しました。');
            } else {
                setError(result.message);
            }
        } catch (e) {
            console.error('Failed to remove administrator', e);
            setError('削除に失敗しました。');
        } finally {
            setRemovingId(null);
        }
    };

    return (
        <>
            {message && <Alert tone="success" role="status">{message}</Alert>}
            {error && <Alert tone="error">{error}</Alert>}

            <Card as="section">
                <CardHeader title="管理者を追加" />
                <form onSubmit={addAdministrator} className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end">
                    <Field label="メールアドレス" className="flex-1">
                        <Input
                            type="email"
                            required
                            value={email}
                            onChange={(event) => setEmail(event.target.value)}
                            placeholder="user@example.com"
                            disabled={busy}
                        />
                    </Field>
                    <Field label="役割" className="sm:w-36">
                        <AdministratorRoleSelect value={role} onChange={setRole} disabled={busy} />
                    </Field>
                    <Button type="submit" disabled={busy || !email.trim()}>追加</Button>
                </form>
                <AdministratorRoleGuide className="mt-4" />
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
                                {administrator.addedAt && (
                                    <p className="mt-0.5 text-xs text-muted-foreground">
                                        {formatDateTime(administrator.addedAt)} に追加
                                    </p>
                                )}
                            </div>
                            {!administrator.isOwner && (
                                <div className="flex items-center gap-3">
                                    <AdministratorRoleSelect
                                        aria-label={`${administrator.name} さんの役割`}
                                        className="w-32"
                                        value={administrator.role}
                                        onChange={(nextRole) => void changeRole(administrator, nextRole)}
                                        disabled={busy}
                                    />
                                    <Button
                                        variant="danger"
                                        size="xs"
                                        aria-label={`${administrator.name} さんを管理者から外す`}
                                        onClick={() => void removeAdministrator(administrator)}
                                        disabled={busy}
                                    >
                                        {removingId === administrator.id ? '処理中…' : '管理者から外す'}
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
