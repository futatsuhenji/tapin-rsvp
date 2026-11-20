// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';

import { getReminderStatus, sendReminder } from './actions';
import type { ReminderStatus } from './actions';

type FetchState = 'idle' | 'loading' | 'error';

function formatDateTime(value: string | null): string {
    if (!value) return '未設定';
    return new Intl.DateTimeFormat('ja-JP', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
    }).format(new Date(value));
}

export default function ReminderPage() {
    const { groupId, eventId } = useParams<{ groupId: string; eventId: string }>();
    const [status, setStatus] = useState<ReminderStatus | null>(null);
    const [fetchState, setFetchState] = useState<FetchState>('loading');
    const [message, setMessage] = useState('');
    const [isSending, setIsSending] = useState(false);
    const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);

    const load = useCallback(async () => {
        if (!groupId || !eventId) return;
        setFetchState('loading');
        try {
            setStatus(await getReminderStatus(groupId, eventId));
            setFetchState('idle');
        } catch (e) {
            console.error(e);
            setFetchState('error');
        }
    }, [groupId, eventId]);

    useEffect(() => {
        void load();
    }, [load]);

    const handleSend = async () => {
        if (!groupId || !eventId || !status) return;
        if (!globalThis.confirm(`未回答の${status.targets}名にリマインドを送信しますか？`)) return;
        setIsSending(true);
        setResult(null);
        try {
            const response = await sendReminder(groupId, eventId, message.trim() || undefined);
            setResult({ ok: response.ok, message: response.ok ? response.data.message : response.message });
            if (response.ok) setMessage('');
        } catch (e) {
            console.error(e);
            setResult({ ok: false, message: '送信中にエラーが発生しました' });
        } finally {
            setIsSending(false);
        }
    };

    if (fetchState === 'loading' && !status) {
        return (
            <div className="flex min-h-screen items-center justify-center bg-gray-50 text-gray-600">読込中…</div>
        );
    }

    if (fetchState === 'error' || !status) {
        return (
            <div className="flex min-h-screen items-center justify-center bg-gray-50 text-gray-600">
                データ取得に失敗しました。
            </div>
        );
    }

    const canSend = !status.unavailableReason && status.targets > 0 && !isSending;

    return (
        <div className="mx-auto max-w-3xl px-4 py-10">
            <header className="mb-6 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                <div>
                    <p className="text-sm text-gray-500">リマインド送信</p>
                    <h1 className="text-2xl font-semibold text-gray-900">未回答者へのリマインド</h1>
                </div>
                <Link
                    href={`/event/${groupId}/${eventId}/manage`}
                    className={[
                        'rounded-md border border-gray-200 bg-white px-3 py-2',
                        'text-sm font-medium text-gray-700 shadow-sm hover:border-gray-300',
                    ].join(' ')}
                >
                    ダッシュボードへ戻る
                </Link>
            </header>

            <section className="space-y-4 rounded-lg border border-gray-200 bg-white p-6 shadow-sm">
                <p className="text-sm text-gray-700">
                    招待メールを送信済みで、まだ出欠を回答していない参加者に、
                    ワンクリックで回答できるボタン付きのリマインドメールを送信します。
                </p>
                <dl className="grid gap-4 sm:grid-cols-2">
                    <div className="rounded-md border border-gray-200 bg-gray-50 p-4">
                        <dt className="text-sm text-gray-500">送信対象（未回答）</dt>
                        <dd className="mt-1 text-2xl font-semibold text-gray-900">{status.targets} 名</dd>
                    </div>
                    <div className="rounded-md border border-gray-200 bg-gray-50 p-4">
                        <dt className="text-sm text-gray-500">回答期限</dt>
                        <dd className="mt-1 text-lg font-semibold text-gray-900">
                            {formatDateTime(status.registrationEndsAt)}
                        </dd>
                    </div>
                </dl>

                {status.unavailableReason && (
                    <p className="rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
                        {status.unavailableReason}ため、リマインドを送信できません。
                    </p>
                )}

                <label className="block">
                    <span className="block text-sm font-medium text-gray-700">追加メッセージ（任意）</span>
                    <textarea
                        value={message}
                        onChange={(event) => setMessage(event.target.value)}
                        rows={5}
                        maxLength={2000}
                        disabled={isSending}
                        className={[
                            'mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-gray-900 shadow-sm',
                            'focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500',
                            'disabled:bg-gray-100',
                        ].join(' ')}
                        placeholder="例: 会場の準備のため、今週中のご回答にご協力ください。"
                    />
                    <span className="mt-1 block text-xs text-gray-500">
                        リマインドメールには、イベント名・日時・場所・回答期限と、出席／欠席のボタンが記載されます。
                    </span>
                </label>

                {result && (
                    <p className={`text-sm ${result.ok ? 'text-emerald-600' : 'text-red-600'}`}>{result.message}</p>
                )}

                <div className="flex flex-wrap items-center gap-3">
                    <button
                        type="button"
                        onClick={() => void handleSend()}
                        disabled={!canSend}
                        className={[
                            'inline-flex items-center justify-center rounded-md bg-blue-600 px-5 py-2',
                            'text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700',
                            'disabled:cursor-not-allowed disabled:opacity-60',
                        ].join(' ')}
                    >
                        {isSending ? '送信中…' : 'リマインドを送信'}
                    </button>
                    <button
                        type="button"
                        onClick={() => void load()}
                        disabled={isSending}
                        className={[
                            'rounded-md border border-gray-200 bg-white px-3 py-2',
                            'text-sm font-medium text-gray-700 shadow-sm hover:border-gray-300',
                        ].join(' ')}
                    >
                        対象者数を更新
                    </button>
                </div>
            </section>
        </div>
    );
}
