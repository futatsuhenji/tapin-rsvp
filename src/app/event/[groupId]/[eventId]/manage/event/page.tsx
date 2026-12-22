// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';

import { getEditableEvent, updateEvent } from './actions';
import { Page, PageHeader, PageMessage } from '@/components/page';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { Checkbox, Field, Input, Textarea } from '@/components/ui/form';
import { Message } from '@/components/ui/message';

import type { FetchState, SaveState } from '@/utils/uiState';
import type { FormEvent } from 'react';

type EventForm = {
    name: string;
    description: string;
    place: string;
    mapUrl: string;
    allowVisitorListSharing: boolean;
    registrationEndsAt: string; // datetime-local string
    startsAt: string; // datetime-local string
    endsAt: string; // datetime-local string
};

function isoToLocalInput(value: string | null): string {
    if (!value) return '';
    const date = new Date(value);
    // eslint-disable-next-line unicorn/consistent-function-scoping
    const pad = (n: number) => n.toString().padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function localToIso(value: string): string | null {
    if (!value) return null;
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export default function EventEditPage() {
    const { groupId, eventId } = useParams<{ groupId: string; eventId: string }>();

    const [fetchState, setFetchState] = useState<FetchState>('loading');
    const [saveState, setSaveState] = useState<SaveState>('idle');
    const [message, setMessage] = useState<string | null>(null);
    const [invitationSent, setInvitationSent] = useState(false);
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

    const [attempt, setAttempt] = useState(0);

    useEffect(() => {
        const load = async () => {
            if (!groupId || !eventId) return;
            setFetchState('loading');
            setMessage(null);
            try {
                const { event, invitationSent: sent } = await getEditableEvent(groupId, eventId);

                setForm({
                    name: event.name || '',
                    description: event.description || '',
                    place: event.place || '',
                    mapUrl: event.mapUrl || '',
                    allowVisitorListSharing: event.allowVisitorListSharing,
                    registrationEndsAt: isoToLocalInput(event.registrationEndsAt),
                    startsAt: isoToLocalInput(event.startsAt),
                    endsAt: isoToLocalInput(event.endsAt),
                });
                setInvitationSent(sent);

                setFetchState('idle');
            } catch (e) {
                console.error(e);
                setFetchState('error');
            }
        };

        load();
    }, [eventId, groupId, attempt]);

    const disabled = fetchState === 'loading' || saveState === 'saving';

    const handleChange = <K extends keyof EventForm>(key: K, value: EventForm[K]) => {
        setForm((previous) => ({ ...previous, [key]: value }));
        setMessage(null);
    };

    const handleSave = async (submitEvent: FormEvent) => {
        submitEvent.preventDefault();
        if (!groupId || !eventId) return;
        setSaveState('saving');
        setMessage(null);
        try {
            const registrationEndsAt = localToIso(form.registrationEndsAt);
            const startsAt = localToIso(form.startsAt);
            const endsAt = localToIso(form.endsAt);
            const result = await updateEvent(groupId, eventId, {
                name: form.name,
                description: form.description,
                place: form.place,
                mapUrl: form.mapUrl,
                allowVisitorListSharing: form.allowVisitorListSharing,
                registrationEndsAt: registrationEndsAt ?? undefined,
                startsAt: startsAt ?? undefined,
                endsAt: endsAt ?? undefined,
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

    if (fetchState === 'loading') return <PageMessage>イベント情報を読み込んでいます…</PageMessage>;
    if (fetchState === 'error') {
        return (
            <PageMessage onRetry={() => setAttempt((previous) => previous + 1)}>
                イベント情報を取得できませんでした。
            </PageMessage>
        );
    }

    return (
        <Page width="3xl" className="space-y-6">
            <PageHeader title="イベント情報" />

            <form onSubmit={handleSave} className="space-y-6">
                <Card as="section" className="space-y-5">
                    <CardHeader title="基本情報" />
                    <Field label="イベント名" required>
                        <Input
                            type="text"
                            value={form.name}
                            onChange={(event) => handleChange('name', event.target.value)}
                            disabled={disabled}
                        />
                    </Field>
                    <Field label="説明">
                        <Textarea
                            value={form.description}
                            onChange={(event) => handleChange('description', event.target.value)}
                            disabled={disabled}
                            rows={4}
                            placeholder="例: 目的やアジェンダなど"
                        />
                    </Field>
                    <Field label="場所" required>
                        <Input
                            type="text"
                            value={form.place}
                            onChange={(event) => handleChange('place', event.target.value)}
                            disabled={disabled}
                            placeholder="例: 第1会議室"
                        />
                    </Field>
                    <Field label="地図のURL">
                        <Input
                            type="url"
                            value={form.mapUrl}
                            onChange={(event) => handleChange('mapUrl', event.target.value)}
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
                                onChange={(event) => handleChange('startsAt', event.target.value)}
                                disabled={disabled}
                            />
                        </Field>
                        <Field label="終了日時" required>
                            <Input
                                type="datetime-local"
                                value={form.endsAt}
                                onChange={(event) => handleChange('endsAt', event.target.value)}
                                disabled={disabled}
                            />
                        </Field>
                        <Field label="回答期限" hint="期限を過ぎると、参加者は回答を変更できなくなります。">
                            <Input
                                type="datetime-local"
                                value={form.registrationEndsAt}
                                onChange={(event) => handleChange('registrationEndsAt', event.target.value)}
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
                        onChange={(event) => handleChange('allowVisitorListSharing', event.target.checked)}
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
        </Page>
    );
}
