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
import { Page, PageHeader } from '@/components/page';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { Field, Input } from '@/components/ui/form';
import { Alert } from '@/components/ui/message';
import { formatDateTime } from '@/utils/dateTime';

import type { FetchState } from '@/utils/uiState';
import type { FormEvent } from 'react';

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

    const addAdministrator = async (event: FormEvent) => {
        event.preventDefault();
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

    const removeAdministrator = async ({ id: userId, name }: Administrator) => {
        if (!groupId || !eventId) return;
        if (!globalThis.confirm(`${name} さんを管理者から外しますか？`)) return;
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

    return (
        <Page width="3xl" className="space-y-6">
            <PageHeader
                title="管理者"
                description="管理者は、参加者の管理やメールの送信、当日の受付など、このイベントの管理画面をすべて利用できます。"
            />

            {message && <Alert tone="success" role="status">{message}</Alert>}
            {error && (
                <Alert tone="error" className="flex flex-wrap items-center justify-between gap-3">
                    {error}
                    {fetchState === 'error' && (
                        <Button variant="secondary" size="sm" onClick={() => void loadAdministrators()}>
                            もう一度読み込む
                        </Button>
                    )}
                </Alert>
            )}

            <Card as="section">
                <CardHeader title="管理者を追加" description="Tap'n出欠を利用したことがある方のメールアドレスを入力してください。" />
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
                    <Button type="submit" disabled={busy || !email.trim()}>管理者に追加</Button>
                </form>
            </Card>

            <Card as="section">
                <CardHeader title={administrators.length > 0 ? `現在の管理者（${administrators.length} 名）` : '現在の管理者'} />
                {administrators.length === 0 ? (
                    <p className="mt-4 text-sm text-muted-foreground">
                        {fetchState === 'loading' ? '読み込んでいます…' : '管理者を表示できません。'}
                    </p>
                ) : (
                    <ul className="mt-3 divide-y">
                        {administrators.map((administrator) => (
                            <li key={administrator.id} className="flex items-center justify-between gap-4 py-3">
                                <div className="min-w-0">
                                    <p className="font-bold wrap-anywhere">
                                        {administrator.name}
                                        {administrator.role === 'owner' && <Badge className="ml-2">オーナー</Badge>}
                                    </p>
                                    <p className="text-sm text-muted-foreground wrap-anywhere">{administrator.email}</p>
                                    {administrator.addedAt && (
                                        <p className="mt-0.5 text-xs text-muted-foreground">
                                            {formatDateTime(administrator.addedAt)} に追加
                                        </p>
                                    )}
                                </div>
                                {administrator.role !== 'owner' && (
                                    <Button
                                        variant="danger"
                                        size="xs"
                                        aria-label={`${administrator.name} さんを管理者から外す`}
                                        onClick={() => void removeAdministrator(administrator)}
                                        disabled={busy}
                                    >
                                        {removingId === administrator.id ? '処理中…' : '管理者から外す'}
                                    </Button>
                                )}
                            </li>
                        ))}
                    </ul>
                )}
            </Card>
        </Page>
    );
}
