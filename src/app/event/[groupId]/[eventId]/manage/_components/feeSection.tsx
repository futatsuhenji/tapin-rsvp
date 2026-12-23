// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useState } from 'react';

import { applyStandardFee } from '../actions';
import type { FeeData } from '../actions';
import { Button } from '@/components/ui/button';
import { Card, CardHeader, Fact, Facts } from '@/components/ui/card';
import { Field, Input } from '@/components/ui/form';
import { Message } from '@/components/ui/message';

import type { SaveState } from '@/utils/uiState';
import type { FormEvent } from 'react';

function formatYen(amount: number): string {
    return `${amount.toLocaleString()} 円`;
}

/** 会費の設定と、徴収状況の合計 */
export default function FeeSection({ groupId, eventId, data, canEdit }: {
    groupId: string;
    eventId: string;
    data: FeeData;
    canEdit: boolean;
}) {
    // 入力中の標準会費（未入力の場合は設定済みの値を表示する）
    const [draft, setDraft] = useState<string | null>(null);
    const input = draft ?? data.standardAmount?.toString() ?? '';
    const [state, setState] = useState<SaveState>('idle');
    const [error, setError] = useState('');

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
            setState('saved');
        } catch (e) {
            console.error(e);
            setState('error');
            setError('会費設定の保存に失敗しました');
        }
    };

    return (
        <Card as="section" id="fees" className="scroll-mt-4">
            <CardHeader
                title="会費"
                description={canEdit && '標準会費を設定すると、参加者全員の会費に適用されます。'}
            />
            <div className="mt-5 grid gap-6 md:grid-cols-2 md:gap-10">
                {canEdit && (
                    <form onSubmit={handleSubmit}>
                        <div className="flex items-end gap-3">
                            <Field label="標準会費（円）" className="flex-1">
                                <Input
                                    type="number"
                                    min={0}
                                    value={input}
                                    onChange={(event) => {
                                        setDraft(event.target.value);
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
                )}
                <Facts className="grid-cols-3 gap-x-4">
                    <Fact label="徴収予定" value={formatYen(data.summary.totalDue)} />
                    <Fact label="徴収済み" value={formatYen(data.summary.totalPaid)} />
                    <Fact label="未収" value={formatYen(data.summary.remaining)} />
                </Facts>
            </div>
        </Card>
    );
}
