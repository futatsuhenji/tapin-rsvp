// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useState } from 'react';

import { updateEvent } from '../actions';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { Checkbox, Field, Input, Textarea } from '@/components/ui/form';
import { Message } from '@/components/ui/message';
import { parseDateTimeInputValue, toDateTimeInputValue } from '@/utils/dateTime';

import type { EditableEvent } from '../actions';
import type { SaveState } from '@/utils/uiState';
import type { FormEvent } from 'react';

type FormValues = {
    name: string;
    description: string;
    place: string;
    mapUrl: string;
    allowVisitorListSharing: boolean;
    registrationEndsAt: string; // datetime-local string
    startsAt: string; // datetime-local string
    endsAt: string; // datetime-local string
};

/** イベント情報の編集フォーム */
export default function EventForm({ groupId, eventId, event, invitationSent }: {
    groupId: string;
    eventId: string;
    event: EditableEvent;
    /** 招待メールを送信済みか（送信済みの場合は、出席者の一覧の共有を変更できない） */
    invitationSent: boolean;
}) {
    const [saveState, setSaveState] = useState<SaveState>('idle');
    const [message, setMessage] = useState<string | null>(null);
    const [form, setForm] = useState<FormValues>(() => ({
        name: event.name,
        description: event.description ?? '',
        place: event.place ?? '',
        mapUrl: event.mapUrl ?? '',
        allowVisitorListSharing: event.allowVisitorListSharing,
        registrationEndsAt: toDateTimeInputValue(event.registrationEndsAt),
        startsAt: toDateTimeInputValue(event.startsAt),
        endsAt: toDateTimeInputValue(event.endsAt),
    }));

    const disabled = saveState === 'saving';

    const handleChange = <K extends keyof FormValues>(key: K, value: FormValues[K]) => {
        setForm((previous) => ({ ...previous, [key]: value }));
        setMessage(null);
    };

    const handleSave = async (submitEvent: FormEvent) => {
        submitEvent.preventDefault();
        setSaveState('saving');
        setMessage(null);
        try {
            const result = await updateEvent(groupId, eventId, {
                name: form.name,
                description: form.description,
                place: form.place,
                mapUrl: form.mapUrl,
                allowVisitorListSharing: form.allowVisitorListSharing,
                registrationEndsAt: parseDateTimeInputValue(form.registrationEndsAt)?.toISOString(),
                startsAt: parseDateTimeInputValue(form.startsAt)?.toISOString(),
                endsAt: parseDateTimeInputValue(form.endsAt)?.toISOString(),
            });

            if (!result.ok) {
                setSaveState('error');
                setMessage('保存に失敗しました');
                return;
            }

            setSaveState('saved');
            setMessage('保存しました');
        } catch (e) {
            console.error(e);
            setSaveState('error');
            setMessage('保存に失敗しました');
        }
    };

    return (
        <form onSubmit={handleSave} className="space-y-6">
            <Card as="section" className="space-y-5">
                <CardHeader title="基本情報" />
                <Field label="イベント名" required>
                    <Input
                        type="text"
                        value={form.name}
                        onChange={(changeEvent) => handleChange('name', changeEvent.target.value)}
                        disabled={disabled}
                    />
                </Field>
                <Field label="説明">
                    <Textarea
                        value={form.description}
                        onChange={(changeEvent) => handleChange('description', changeEvent.target.value)}
                        disabled={disabled}
                        rows={4}
                        placeholder="例: 目的やアジェンダなど"
                    />
                </Field>
                <Field label="場所" required>
                    <Input
                        type="text"
                        value={form.place}
                        onChange={(changeEvent) => handleChange('place', changeEvent.target.value)}
                        disabled={disabled}
                        placeholder="例: 第1会議室"
                    />
                </Field>
                <Field label="地図のURL">
                    <Input
                        type="url"
                        value={form.mapUrl}
                        onChange={(changeEvent) => handleChange('mapUrl', changeEvent.target.value)}
                        disabled={disabled}
                        placeholder="https://"
                    />
                </Field>
            </Card>

            <Card as="section">
                <CardHeader title="日程" />
                <div className="mt-5 grid gap-5 sm:grid-cols-2">
                    <Field label="開始日時" required>
                        <Input
                            type="datetime-local"
                            value={form.startsAt}
                            onChange={(changeEvent) => handleChange('startsAt', changeEvent.target.value)}
                            disabled={disabled}
                        />
                    </Field>
                    <Field label="終了日時" required>
                        <Input
                            type="datetime-local"
                            value={form.endsAt}
                            onChange={(changeEvent) => handleChange('endsAt', changeEvent.target.value)}
                            disabled={disabled}
                        />
                    </Field>
                    <Field label="回答期限" hint="期限を過ぎると、参加者は回答を変更できなくなります。">
                        <Input
                            type="datetime-local"
                            value={form.registrationEndsAt}
                            onChange={(changeEvent) => handleChange('registrationEndsAt', changeEvent.target.value)}
                            disabled={disabled}
                        />
                    </Field>
                </div>
            </Card>

            <Card as="section">
                <CardHeader title="出席者の一覧の共有" />
                <Checkbox
                    className="mt-4"
                    checked={form.allowVisitorListSharing}
                    onChange={(changeEvent) => handleChange('allowVisitorListSharing', changeEvent.target.checked)}
                    disabled={disabled || invitationSent}
                >
                    出席者同士で、出席者の一覧（氏名）を閲覧できるようにする
                </Checkbox>
                <Message tone="muted" className="mt-2">
                    {invitationSent
                        ? '招待メールを送信済みのため、この設定は変更できません。'
                        : '有効にすると、招待メールにその旨が自動で記載されます。招待メールの送信後は変更できません。'}
                </Message>
            </Card>

            <div className="flex flex-wrap items-center gap-4">
                <Button type="submit" disabled={disabled}>
                    {saveState === 'saving' ? '保存中…' : '変更を保存'}
                </Button>
                <div role="status">
                    {message && <Message tone={saveState === 'error' ? 'error' : 'success'}>{message}</Message>}
                </div>
            </div>
        </form>
    );
}
