// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useState } from 'react';

import TimetableItemForm from './timetableItemForm';
import TimetableEntry from '../../../_components/timetableEntry';
import { addTimetableItem, removeTimetableItem, updateTimetableItem } from '../actions';
import { useDialogs } from '@/components/dialogProvider';
import { Button } from '@/components/ui/button';
import { Card, CardHeader, EmptyState } from '@/components/ui/card';
import { Alert, Message } from '@/components/ui/message';
import { groupTimetableByDate, isOutsideEventPeriod } from '@/utils/timetable';

import type { TimetableItemInput } from '../actions';
import type { EventPeriod, TimetableItem } from '@/utils/timetable';

/** タイムテーブルの項目の追加フォームと一覧 */
export default function TimetableManager({ groupId, eventId, items, period }: {
    groupId: string;
    eventId: string;
    /** 開始日時の順に並んだ項目 */
    items: readonly TimetableItem[];
    period: EventPeriod;
}) {
    const { confirm } = useDialogs();
    const [editingId, setEditingId] = useState<string | null>(null);
    const [removingId, setRemovingId] = useState<string | null>(null);
    const [message, setMessage] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    const lastItem = items.at(-1);

    const addItem = async (input: TimetableItemInput) => {
        setMessage(null);
        setError(null);
        const result = await addTimetableItem(groupId, eventId, input);
        if (result.ok) setMessage(`「${input.title.trim()}」を追加しました。`);
        return result;
    };

    const updateItem = async (itemId: string, input: TimetableItemInput) => {
        setMessage(null);
        setError(null);
        const result = await updateTimetableItem(groupId, eventId, itemId, input);
        if (result.ok) {
            setEditingId(null);
            setMessage(`「${input.title.trim()}」を保存しました。`);
        }
        return result;
    };

    const removeItem = async ({ id, title }: TimetableItem) => {
        const confirmed = await confirm({
            title: `「${title}」を削除しますか？`,
            confirmLabel: '削除',
            isDanger: true,
        });
        if (!confirmed) return;
        setRemovingId(id);
        setMessage(null);
        setError(null);
        try {
            const result = await removeTimetableItem(groupId, eventId, id);
            if (result.ok) {
                setMessage(`「${title}」を削除しました。`);
            } else {
                setError(result.message);
            }
        } catch (e) {
            console.error('Failed to remove timetable item', e);
            setError('削除に失敗しました。');
        } finally {
            setRemovingId(null);
        }
    };

    return (
        <>
            <Card as="section">
                <CardHeader title="項目を追加" className="mb-4" />
                <TimetableItemForm
                    defaultStartsAt={lastItem?.endsAt ?? lastItem?.startsAt ?? period.startsAt}
                    period={period}
                    submitLabel="項目を追加"
                    onSubmit={addItem}
                />
            </Card>

            {message && <Alert tone="success" role="status">{message}</Alert>}
            {error && <Alert tone="error">{error}</Alert>}

            {items.length === 0 ? (
                <EmptyState title="項目はまだありません">
                    項目を追加するまで、参加者向けページにタイムテーブルは表示されません。
                </EmptyState>
            ) : (
                <Card as="section">
                    <CardHeader title={`現在の項目（${items.length} 件）`} />
                    {groupTimetableByDate(items).map((group) => (
                        <div key={group.date} className="mt-5">
                            <h3 className="border-b pb-2 font-bold">{group.label}</h3>
                            <ol className="divide-y">
                                {group.items.map((item) => (
                                    <li key={item.id} className="py-4 last:pb-0">
                                        {editingId === item.id ? (
                                            <TimetableItemForm
                                                item={item}
                                                period={period}
                                                submitLabel="変更を保存"
                                                onSubmit={(input) => updateItem(item.id, input)}
                                                onCancel={() => setEditingId(null)}
                                            />
                                        ) : (
                                            <ItemRow
                                                item={item}
                                                isOutside={isOutsideEventPeriod(item, period)}
                                                isRemoving={removingId === item.id}
                                                disabled={removingId !== null}
                                                onEdit={() => setEditingId(item.id)}
                                                onRemove={() => void removeItem(item)}
                                            />
                                        )}
                                    </li>
                                ))}
                            </ol>
                        </div>
                    ))}
                </Card>
            )}
        </>
    );
}

/** 項目の内容と、編集・削除のボタン */
function ItemRow({ item, isOutside, isRemoving, disabled, onEdit, onRemove }: {
    item: TimetableItem;
    /** イベントの開催時間から外れているか */
    isOutside: boolean;
    isRemoving: boolean;
    disabled: boolean;
    onEdit: () => void;
    onRemove: () => void;
}) {
    return (
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
            <TimetableEntry item={item}>
                {isOutside && <Message tone="warn" className="mt-1">イベントの開催時間から外れています</Message>}
            </TimetableEntry>
            <div className="flex shrink-0 gap-1 sm:-mt-1">
                <Button
                    variant="ghost"
                    size="sm"
                    aria-label={`「${item.title}」を編集`}
                    onClick={onEdit}
                    disabled={disabled}
                >
                    編集
                </Button>
                <Button
                    variant="danger"
                    size="sm"
                    aria-label={`「${item.title}」を削除`}
                    onClick={onRemove}
                    disabled={disabled}
                >
                    {isRemoving ? '削除中…' : '削除'}
                </Button>
            </div>
        </div>
    );
}
