// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';

import { getEditableEvent, updateEvent } from './actions';
import { PageContainer, PageHeader } from '@/components/page';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { Checkbox, Field, Input, Textarea } from '@/components/ui/form';
import { Alert, Message } from '@/components/ui/message';

import type { FetchState, SaveState } from '@/utils/uiState';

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
                setMessage('データの取得に失敗しました');
            }
        };

        load();
    }, [eventId, groupId]);

    const disabled = fetchState === 'loading' || saveState === 'saving';

    const handleChange = <K extends keyof EventForm>(key: K, value: EventForm[K]) => {
        setForm((previous) => ({ ...previous, [key]: value }));
    };

    const handleSave = async () => {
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

    return (
        <PageContainer width="4xl" className="py-8">
            <PageHeader
                className="mb-6"
                label="イベント情報編集"
                title={form.name || 'イベント情報'}
                actions={(
                    <Button onClick={handleSave} disabled={disabled}>
                        {saveState === 'saving' ? '保存中…' : '保存'}
                    </Button>
                )}
            />

            {fetchState === 'loading' ? (
                <Card className="text-gray-600">読込中…</Card>
            ) : (
                <div className="space-y-6">
                    <Card as="section" className="space-y-4">
                        <CardHeader title="基本情報" />
                        <Field label="イベント名" required>
                            <Input
                                type="text"
                                value={form.name}
                                onChange={(e) => handleChange('name', e.target.value)}
                                disabled={disabled}
                                placeholder="例: キックオフミーティング"
                            />
                        </Field>
                        <Field label="説明">
                            <Textarea
                                value={form.description}
                                onChange={(e) => handleChange('description', e.target.value)}
                                disabled={disabled}
                                rows={3}
                                placeholder="例: 目的やアジェンダなど"
                            />
                        </Field>
                        <Field label="場所" required>
                            <Input
                                type="text"
                                value={form.place}
                                onChange={(e) => handleChange('place', e.target.value)}
                                disabled={disabled}
                                placeholder="例: 第1会議室"
                            />
                        </Field>
                        <Field label="地図URL">
                            <Input
                                type="url"
                                value={form.mapUrl}
                                onChange={(e) => handleChange('mapUrl', e.target.value)}
                                disabled={disabled}
                                placeholder="https://"
                            />
                        </Field>
                        <Field as="div" label="参加者一覧の共有可否">
                            <Checkbox
                                checked={form.allowVisitorListSharing}
                                onChange={(e) => handleChange('allowVisitorListSharing', e.target.checked)}
                                disabled={disabled || invitationSent}
                            >
                                出席者同士で、出席者の一覧（氏名）を閲覧できるようにする
                            </Checkbox>
                            <Message tone="muted" className="mt-1">
                                有効にすると、招待メールにその旨が自動で記載されます。招待メールの送信後は変更できません。
                            </Message>
                            {invitationSent && (
                                <Message tone="muted" className="mt-1">
                                    招待メール送信済みのため、この設定は編集できません
                                </Message>
                            )}
                        </Field>
                    </Card>

                    <Card as="section">
                        <CardHeader title="スケジュール" />
                        <div className="mt-4 grid gap-4 md:grid-cols-2">
                            <Field label="開始日時" required>
                                <Input
                                    type="datetime-local"
                                    value={form.startsAt}
                                    onChange={(e) => handleChange('startsAt', e.target.value)}
                                    disabled={disabled}
                                />
                            </Field>
                            <Field label="終了日時" required>
                                <Input
                                    type="datetime-local"
                                    value={form.endsAt}
                                    onChange={(e) => handleChange('endsAt', e.target.value)}
                                    disabled={disabled}
                                />
                            </Field>
                            <Field label="回答期限">
                                <Input
                                    type="datetime-local"
                                    value={form.registrationEndsAt}
                                    onChange={(e) => handleChange('registrationEndsAt', e.target.value)}
                                    disabled={disabled}
                                />
                            </Field>
                        </div>
                        <Message tone="muted" className="mt-2">保存するとイベント情報が更新されます。</Message>
                    </Card>

                    {message && <Alert tone={saveState === 'error' ? 'error' : 'success'}>{message}</Alert>}
                </div>
            )}
        </PageContainer>
    );
}
