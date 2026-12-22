// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useCallback, useEffect, useState } from 'react';

import { applyStandardFee, getFeeData } from '../actions';
import type { FeeData } from '../actions';
import { Button } from '@/components/ui/button';
import { Card, CardHeader, Fact, Facts } from '@/components/ui/card';
import { Field, Input } from '@/components/ui/form';
import { Message } from '@/components/ui/message';

import type { SaveState } from '@/utils/uiState';
import type { FormEvent } from 'react';

function formatYen(amount: number | undefined): string {
    return amount === undefined ? '-' : `${amount.toLocaleString()} 円`;
}

/** 会費の設定と、徴収状況の合計 */
export default function FeeSection({ groupId, eventId, revision }: {
    groupId: string;
    eventId: string;
    /** 値が変わると会費情報を取得し直す */
    revision: unknown;
}) {
    const [data, setData] = useState<FeeData | null>(null);
    const [input, setInput] = useState('');
    const [loadFailed, setLoadFailed] = useState(false);
    const [state, setState] = useState<SaveState>('idle');
    const [error, setError] = useState('');

    const show = (next: FeeData) => {
        setData(next);
        setInput(next.standardAmount?.toString() ?? '');
    };

    const load = useCallback(async () => {
        setLoadFailed(false);
        try {
            show(await getFeeData(groupId, eventId));
        } catch (e) {
            console.error(e);
            setLoadFailed(true);
        }
    }, [groupId, eventId]);

    useEffect(() => {
        void load();
    }, [load, revision]);

    const handleSubmit = async (event: FormEvent) => {
        event.preventDefault();
        const amount = Number.parseInt(input, 10);
        if (Number.isNaN(amount) || amount < 0) {
            setState('error');
            setError('0以上の数値を入力してください');
            return;
        }
        setState('saving');
        setError('');
        try {
            const result = await applyStandardFee(groupId, eventId, amount);
            if (!result.ok) {
                setState('error');
                setError(result.message);
                return;
            }
            show(result.data);
            setState('saved');
        } catch (e) {
            console.error(e);
            setState('error');
            setError('会費設定の保存に失敗しました');
        }
    };

    return (
        <Card as="section" id="fees" className="scroll-mt-4">
            <CardHeader title="会費" description="標準会費を設定すると、参加者全員の会費に適用されます。" />
            <div className="mt-5 grid gap-6 md:grid-cols-2 md:gap-10">
                <form onSubmit={handleSubmit}>
                    <div className="flex items-end gap-3">
                        <Field label="標準会費（円）" className="flex-1">
                            <Input
                                type="number"
                                min={0}
                                value={input}
                                onChange={(event) => {
                                    setInput(event.target.value);
                                    setState('idle');
                                }}
                                placeholder="例: 2000"
                            />
                        </Field>
                        <Button type="submit" variant="secondary" disabled={state === 'saving'}>
                            {state === 'saving' ? '適用中…' : '全員に適用'}
                        </Button>
                    </div>
                    <div role="status">
                        {state === 'error' && <Message tone="error" className="mt-2">{error}</Message>}
                        {state === 'saved' && <Message tone="success" className="mt-2">会費設定を更新しました</Message>}
                    </div>
                </form>
                {loadFailed ? (
                    <div>
                        <Message tone="error">会費情報の取得に失敗しました</Message>
                        <Button variant="secondary" size="sm" className="mt-2" onClick={() => void load()}>
                            もう一度読み込む
                        </Button>
                    </div>
                ) : (
                    <Facts className="grid-cols-3 gap-x-4">
                        <Fact label="徴収予定" value={formatYen(data?.summary.totalDue)} />
                        <Fact label="徴収済み" value={formatYen(data?.summary.totalPaid)} />
                        <Fact label="未収" value={formatYen(data?.summary.remaining)} />
                    </Facts>
                )}
            </div>
        </Card>
    );
}
