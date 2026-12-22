// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useEffect, useMemo, useState } from 'react';
import { useParams } from 'next/navigation';

import {
    addAdministrator as addAdministratorAction,
    getAdministrators,
    removeAdministrator as removeAdministratorAction,
} from './actions';
import type { Administrator } from './actions';
import { Badge } from '@/components/ui/badge';
import { Button, ButtonLink } from '@/components/ui/button';
import { Card, CardHeader, EmptyCard } from '@/components/ui/card';
import { Input } from '@/components/ui/form';
import { Alert } from '@/components/ui/message';
import { formatDateTime } from '@/utils/dateTime';

import type { FetchState } from '@/utils/uiState';

export default function AdministratorsPage() {
    const { groupId, eventId } = useParams<{ groupId: string; eventId: string }>();

    const [administrators, setAdministrators] = useState<Administrator[]>([]);
    const [email, setEmail] = useState('');
    const [fetchState, setFetchState] = useState<FetchState>('loading');
    const [message, setMessage] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [removingId, setRemovingId] = useState<string | null>(null);
    const busy = useMemo(() => fetchState === 'loading' || removingId !== null, [fetchState, removingId]);

    const loadAdministrators = async () => {
        if (!groupId || !eventId) return;
        setFetchState('loading');
        setError(null);
        try {
            setAdministrators(await getAdministrators(groupId, eventId));
            setFetchState('idle');
        } catch (e) {
            console.error('Failed to load administrators', e);
            setError('管理者リストの取得に失敗しました。');
            setFetchState('error');
        }
    };

    const addAdministrator = async () => {
        if (!email.trim() || !groupId || !eventId) return;
        setMessage(null);
        setError(null);
        setFetchState('loading');
        try {
            const result = await addAdministratorAction(groupId, eventId, email.trim());
            if (result.ok) {
                setEmail('');
                setMessage('管理者を追加しました。');
                await loadAdministrators();
            } else {
                setError(result.message);
                setFetchState('idle');
            }
        } catch (e) {
            console.error('Failed to add administrator', e);
            setError('追加に失敗しました。');
            setFetchState('idle');
        }
    };

    const removeAdministrator = async (userId: string) => {
        if (!groupId || !eventId) return;
        setRemovingId(userId);
        setError(null);
        setMessage(null);
        try {
            const result = await removeAdministratorAction(groupId, eventId, userId);
            if (result.ok) {
                setMessage('管理者を削除しました。');
                await loadAdministrators();
            } else {
                setError(result.message);
            }
        } catch (e) {
            console.error('Failed to remove administrator', e);
            setError('削除に失敗しました。');
        } finally {
            setRemovingId(null);
            setFetchState('idle');
        }
    };

    useEffect(() => {
        loadAdministrators();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [groupId, eventId]);

    const owner = administrators.find((admin) => admin.role === 'owner');
    const delegates = administrators.filter((admin) => admin.role === 'admin');

    return (
        <div className="min-h-screen bg-slate-50">
            <div className="bg-gradient-to-r from-slate-900 via-indigo-800 to-sky-700 text-white">
                <div className="mx-auto flex max-w-5xl flex-col gap-3 px-6 py-10">
                    <p className="text-sm font-semibold tracking-wide text-sky-100">Admin Console</p>
                    <h1 className="text-3xl font-bold leading-tight">イベント管理者の設定</h1>
                    <p className="max-w-3xl text-slate-100">オーナーに加えて複数の管理者を招待できます。メールアドレスで追加し、必要に応じて権限を整理してください。</p>
                    <div className="mt-2 flex flex-wrap gap-3">
                        <ButtonLink href={`/event/${groupId}/${eventId}`}>イベントページを見る</ButtonLink>
                    </div>
                </div>
            </div>

            <div className="mx-auto -mt-8 flex max-w-5xl flex-col gap-6 px-6 pb-12">
                <Card as="section">
                    <CardHeader
                        title="管理者を招待"
                        description="メールアドレスを入力すると既存ユーザーを管理者として追加します。"
                    >
                        <Button
                            variant="secondary"
                            size="sm"
                            onClick={loadAdministrators}
                            disabled={fetchState === 'loading'}
                        >
                            最新の状態を取得
                        </Button>
                    </CardHeader>
                    <div className="mt-4 flex flex-col gap-3 sm:flex-row">
                        <Input
                            type="email"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            placeholder="user@example.com"
                            aria-label="メールアドレス"
                            disabled={busy}
                        />
                        <Button onClick={addAdministrator} disabled={busy || !email.trim()} className="whitespace-nowrap">
                            {fetchState === 'loading' ? '処理中…' : '管理者に追加'}
                        </Button>
                    </div>
                    {message && <Alert tone="success" className="mt-3">{message}</Alert>}
                    {error && <Alert tone="error" className="mt-3">{error}</Alert>}
                </Card>

                <section className="space-y-4">
                    <div className="flex items-center justify-between">
                        <h3 className="text-sm font-semibold tracking-wide text-slate-700">現在の管理者</h3>
                        <span className="text-xs text-slate-500">合計 {administrators.length} 名</span>
                    </div>

                    {fetchState === 'loading' && administrators.length === 0 ? (
                        <div className="grid gap-3 sm:grid-cols-2">
                            {Array.from({ length: 2 }).map((_, index) => (
                                <Card key={index} className="animate-pulse p-4">
                                    <div className="h-4 w-32 rounded bg-slate-200" />
                                    <div className="mt-2 h-3 w-24 rounded bg-slate-100" />
                                    <div className="mt-4 h-8 w-full rounded bg-slate-100" />
                                </Card>
                            ))}
                        </div>
                    // eslint-disable-next-line sonarjs/no-nested-conditional
                    ) : (administrators.length === 0 ? (
                        <EmptyCard>まだ管理者がいません。メールアドレスを入力して追加してください。</EmptyCard>
                    ) : (
                        <div className="grid gap-3 sm:grid-cols-2">
                            {owner && (
                                <AdminCard
                                    key={owner.id}
                                    admin={owner}
                                    onRemove={null}
                                    disabled={busy}
                                />
                            )}
                            {delegates.map((admin) => (
                                <AdminCard
                                    key={admin.id}
                                    admin={admin}
                                    onRemove={() => removeAdministrator(admin.id)}
                                    disabled={busy && removingId !== admin.id}
                                    removing={removingId === admin.id}
                                />
                            ))}
                        </div>
                    ))}
                </section>
            </div>
        </div>
    );
}

function AdminCard({
    admin,
    onRemove,
    disabled,
    removing,
}: {
    admin: Administrator;
    onRemove: (() => void) | null;
    disabled?: boolean;
    removing?: boolean;
}) {
    return (
        <Card className="p-5">
            <div className="flex items-start justify-between gap-3">
                <div>
                    <p className="text-base font-semibold text-gray-900">{admin.name}</p>
                    <p className="text-sm text-gray-600">{admin.email}</p>
                </div>
                <Badge tone={admin.role === 'owner' ? 'amber' : 'indigo'}>
                    {admin.role === 'owner' ? 'オーナー' : '管理者'}
                </Badge>
            </div>
            <div className="mt-3 flex items-center justify-between text-xs text-gray-500">
                <span>追加日: {formatDateTime(admin.addedAt, '作成時に自動付与')}</span>
                {onRemove && (
                    <Button variant="danger" size="xs" onClick={onRemove} disabled={disabled}>
                        {removing ? '削除中…' : '権限を外す'}
                    </Button>
                )}
            </div>
        </Card>
    );
}
