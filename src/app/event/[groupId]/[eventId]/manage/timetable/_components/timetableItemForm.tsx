// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { Field, Input, Textarea } from '@/components/ui/form';
import { Alert, Message } from '@/components/ui/message';
import { parseDateTimeInputValue, toDateTimeInputValue } from '@/utils/dateTime';
import { isOutsideEventPeriod, TIMETABLE_MAX_LENGTH } from '@/utils/timetable';

import type { TimetableItemInput } from '../actions';
import type { ActionResult } from '@/utils/action';
import type { EventPeriod, TimetableItem } from '@/utils/timetable';
import type { FormEvent } from 'react';

type FormValues = {
    startsAt: string; // datetime-local string
    endsAt: string; // datetime-local string
    title: string;
    place: string;
    description: string;
};

/** タイムテーブルの項目の入力フォーム */
export default function TimetableItemForm({ item, defaultStartsAt = null, period, submitLabel, onSubmit, onCancel }: {
    /** 編集する項目（追加する場合は省略する） */
    item?: TimetableItem;
    /** 追加する場合の、開始日時の初期値 */
    defaultStartsAt?: string | null;
    period: EventPeriod;
    submitLabel: string;
    onSubmit: (input: TimetableItemInput) => Promise<ActionResult>;
    onCancel?: () => void;
}) {
    const [form, setForm] = useState<FormValues>(() => ({
        startsAt: toDateTimeInputValue(item?.startsAt ?? defaultStartsAt),
        endsAt: toDateTimeInputValue(item?.endsAt ?? null),
        title: item?.title ?? '',
        place: item?.place ?? '',
        description: item?.description ?? '',
    }));
    const [isSaving, setIsSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const startsAt = parseDateTimeInputValue(form.startsAt)?.toISOString() ?? null;
    const endsAt = parseDateTimeInputValue(form.endsAt)?.toISOString() ?? null;
    const isEndBeforeStart = startsAt !== null && endsAt !== null && new Date(endsAt) < new Date(startsAt);
    const isOutside = startsAt !== null && !isEndBeforeStart && isOutsideEventPeriod({ startsAt, endsAt }, period);

    const handleChange = (key: keyof FormValues, value: string) => {
        setForm((previous) => ({ ...previous, [key]: value }));
        setError(null);
    };

    const handleSubmit = async (submitEvent: FormEvent) => {
        submitEvent.preventDefault();
        if (!startsAt || isEndBeforeStart) return;
        setIsSaving(true);
        setError(null);
        try {
            const { title, place, description } = form;
            const result = await onSubmit({ startsAt, endsAt, title, place, description });
            if (!result.ok) {
                setError(result.message);
            } else if (!item) {
                // 続けて次の項目を入力できるようにする
                setForm({ startsAt: form.endsAt || form.startsAt, endsAt: '', title: '', place: '', description: '' });
            }
        } catch (e) {
            console.error('Failed to save timetable item', e);
            setError('保存に失敗しました。');
        } finally {
            setIsSaving(false);
        }
    };

    return (
        <form onSubmit={handleSubmit}>
            <fieldset disabled={isSaving} className="min-w-0 space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="開始日時" required>
                        <Input
                            type="datetime-local"
                            required
                            value={form.startsAt}
                            onChange={(event) => handleChange('startsAt', event.target.value)}
                        />
                    </Field>
                    <Field label="終了日時">
                        <Input
                            type="datetime-local"
                            value={form.endsAt}
                            onChange={(event) => handleChange('endsAt', event.target.value)}
                        />
                    </Field>
                </div>
                <div role="status" className="space-y-4 empty:hidden">
                    {isEndBeforeStart && <Message tone="error">終了日時は、開始日時以降にしてください。</Message>}
                    {isOutside && <Message tone="warn">イベントの開催時間から外れています。このまま保存することもできます。</Message>}
                </div>
                <Field label="タイトル" required>
                    <Input
                        type="text"
                        required
                        maxLength={TIMETABLE_MAX_LENGTH.title}
                        value={form.title}
                        onChange={(event) => handleChange('title', event.target.value)}
                        placeholder="例: 開会のあいさつ"
                    />
                </Field>
                <Field label="場所">
                    <Input
                        type="text"
                        maxLength={TIMETABLE_MAX_LENGTH.place}
                        value={form.place}
                        onChange={(event) => handleChange('place', event.target.value)}
                        placeholder="例: 第1会議室"
                    />
                </Field>
                <Field label="説明">
                    <Textarea
                        rows={3}
                        maxLength={TIMETABLE_MAX_LENGTH.description}
                        value={form.description}
                        onChange={(event) => handleChange('description', event.target.value)}
                    />
                </Field>
            </fieldset>
            {error && <Alert tone="error" className="mt-4">{error}</Alert>}
            <div className="mt-5 flex flex-wrap gap-3">
                <Button type="submit" disabled={isSaving || isEndBeforeStart}>
                    {isSaving ? '保存中…' : submitLabel}
                </Button>
                {onCancel && <Button variant="secondary" onClick={onCancel} disabled={isSaving}>キャンセル</Button>}
            </div>
        </form>
    );
}
