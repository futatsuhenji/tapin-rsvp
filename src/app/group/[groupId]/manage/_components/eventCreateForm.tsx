// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { createEvent } from '../actions';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Checkbox, Field, Input, Textarea } from '@/components/ui/form';
import { Message } from '@/components/ui/message';

import type { EventForm } from '../actions';
import type { SaveState } from '@/utils/uiState';
import type { FormEvent } from 'react';

/** イベントの作成フォーム（作成後はイベントの管理画面を開く） */
export default function EventCreateForm({ groupId }: { groupId: string }) {
    const router = useRouter();
    const [saveState, setSaveState] = useState<SaveState>('idle');
    const [form, setForm] = useState<EventForm>({
        name: '',
        description: '',
        place: '',
        mapUrl: '',
        allowVisitorListSharing: false,
        registrationEndsAt: '',
        startsAt: '',
        endsAt: '',
    });

    const handleSubmit = async (event: FormEvent) => {
        event.preventDefault();
        setSaveState('saving');
        try {
            const createdId = await createEvent(groupId, form);
            setSaveState('saved');
            router.push(`/event/${groupId}/${createdId}/manage`);
        } catch (e) {
            console.error(e);
            setSaveState('error');
        }
    };

    const handleChange = <K extends keyof EventForm>(key: K, value: EventForm[K]) => {
        setForm((previous) => ({ ...previous, [key]: value }));
    };

    return (
        <Card>
            <form onSubmit={handleSubmit} className="space-y-5">
                <Field label="イベント名" required>
                    <Input
                        type="text"
                        required
                        value={form.name}
                        onChange={(event) => handleChange('name', event.target.value)}
                        placeholder="例: 新入生歓迎会"
                    />
                </Field>
                <Field label="説明">
                    <Textarea
                        value={form.description}
                        onChange={(event) => handleChange('description', event.target.value)}
                        rows={3}
                    />
                </Field>
                <div className="grid gap-5 sm:grid-cols-2">
                    <Field label="場所">
                        <Input
                            type="text"
                            value={form.place}
                            onChange={(event) => handleChange('place', event.target.value)}
                        />
                    </Field>
                    <Field label="地図のURL">
                        <Input
                            type="url"
                            value={form.mapUrl}
                            onChange={(event) => handleChange('mapUrl', event.target.value)}
                            placeholder="https://"
                        />
                    </Field>
                    <Field label="開始日時">
                        <Input
                            type="datetime-local"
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
                    <Field label="回答期限">
                        <Input
                            type="datetime-local"
                            value={form.registrationEndsAt}
                            onChange={(event) => handleChange('registrationEndsAt', event.target.value)}
                        />
                    </Field>
                </div>
                <Checkbox
                    checked={form.allowVisitorListSharing}
                    onChange={(event) => handleChange('allowVisitorListSharing', event.target.checked)}
                >
                    出席者同士で、出席者の一覧（氏名）を閲覧できるようにする
                </Checkbox>
                <div className="flex flex-wrap items-center gap-4">
                    <Button type="submit" disabled={saveState === 'saving' || saveState === 'saved'}>
                        {saveState === 'saving' ? '作成中…' : 'イベントを作成'}
                    </Button>
                    <div role="status">
                        {saveState === 'saved' && <Message tone="success">作成しました。管理画面を開きます…</Message>}
                        {saveState === 'error' && <Message tone="error">イベントを作成できませんでした</Message>}
                    </div>
                </div>
            </form>
        </Card>
    );
}
