// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

import Breadcrumbs from '@/components/breadcrumbs';
import { Page, PageHeader } from '@/components/page';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { Checkbox, Field, Input, Textarea } from '@/components/ui/form';
import { Message } from '@/components/ui/message';

import type { SaveState } from '@/utils/uiState';
import type { FormEvent } from 'react';

export type GroupDetail = {
    id: string;
    name: string;
    description: string | null;
    ownerId: string;
    ownerName?: string;
    ownerEmail?: string;
};

export type Administrator = {
    id: string;
    name: string;
    email: string;
    role: 'owner' | 'admin';
    addedAt: string | null;
};

export type EventForm = {
    name: string;
    description: string;
    place: string;
    mapUrl: string;
    allowVisitorListSharing: boolean;
    registrationEndsAt: string; // datetime-local
    startsAt: string; // datetime-local
    endsAt: string; // datetime-local
};

export type GroupManageActions = {
    updateGroup: (groupId: string, name: string, description: string) => Promise<GroupDetail>;
    addAdministrator: (groupId: string, email: string) => Promise<Administrator>;
    removeAdministrator: (groupId: string, userId: string) => Promise<void>;
    createEvent: (groupId: string, form: EventForm) => Promise<string>;
};

export default function GroupManagePage({
    groupId,
    initialGroup,
    initialAdministrators,
    actions,
}: {
    groupId: string;
    initialGroup: GroupDetail;
    initialAdministrators: Administrator[];
    actions: GroupManageActions;
}) {
    const router = useRouter();

    const [group, setGroup] = useState<GroupDetail>(initialGroup);
    const [admins, setAdmins] = useState<Administrator[]>(initialAdministrators);

    const [groupSaveState, setGroupSaveState] = useState<SaveState>('idle');
    const [adminSaveState, setAdminSaveState] = useState<SaveState>('idle');
    const [adminMessage, setAdminMessage] = useState('');
    const [eventSaveState, setEventSaveState] = useState<SaveState>('idle');

    const [newAdminEmail, setNewAdminEmail] = useState('');

    const [eventForm, setEventForm] = useState<EventForm>({
        name: '',
        description: '',
        place: '',
        mapUrl: '',
        allowVisitorListSharing: false,
        registrationEndsAt: '',
        startsAt: '',
        endsAt: '',
    });

    const [groupName, setGroupName] = useState(initialGroup.name);
    const [groupDescription, setGroupDescription] = useState(initialGroup.description ?? '');

    const handleGroupSave = async (event: FormEvent) => {
        event.preventDefault();
        setGroupSaveState('saving');
        try {
            const updated = await actions.updateGroup(groupId, groupName, groupDescription);
            setGroup(updated);
            setGroupSaveState('saved');
        } catch (e) {
            console.error(e);
            setGroupSaveState('error');
        }
    };

    const handleAdminAdd = async (event: FormEvent) => {
        event.preventDefault();
        if (!groupId || !newAdminEmail.trim()) return;
        setAdminSaveState('saving');
        try {
            const administrator = await actions.addAdministrator(groupId, newAdminEmail.trim());
            setAdmins((previous) => [...previous, administrator]);
            setNewAdminEmail('');
            setAdminSaveState('saved');
            setAdminMessage(`${administrator.name} さんを追加しました`);
        } catch (e) {
            console.error(e);
            setAdminSaveState('error');
            setAdminMessage('追加できませんでした。Tap\'n出欠に登録済みのメールアドレスか確認してください。');
        }
    };

    const handleAdminRemove = async ({ id: userId, name }: Administrator) => {
        if (!globalThis.confirm(`${name} さんをグループ管理者から外しますか？`)) return;
        setAdminSaveState('saving');
        try {
            await actions.removeAdministrator(groupId, userId);
            setAdmins((previous) => previous.filter((admin) => admin.id !== userId));
            setAdminSaveState('saved');
            setAdminMessage(`${name} さんを管理者から外しました`);
        } catch (e) {
            console.error(e);
            setAdminSaveState('error');
            setAdminMessage('管理者から外せませんでした');
        }
    };

    const handleEventCreate = async (event: FormEvent) => {
        event.preventDefault();
        setEventSaveState('saving');
        try {
            const createdId = await actions.createEvent(groupId, eventForm);
            setEventSaveState('saved');
            router.push(`/event/${groupId}/${createdId}/manage`);
        } catch (e) {
            console.error(e);
            setEventSaveState('error');
        }
    };

    const handleEventFormChange = <K extends keyof EventForm>(key: K, value: EventForm[K]) => {
        setEventForm((previous) => ({ ...previous, [key]: value }));
    };

    return (
        <Page width="4xl" className="space-y-6">
            <Breadcrumbs
                items={[
                    { label: 'マイページ', href: '/mypage' },
                    { label: group.name, href: `/event/${groupId}` },
                    { label: 'グループの管理' },
                ]}
            />
            <PageHeader title="グループの管理" description={group.name} />

            <Card as="section" id="new-event" className="scroll-mt-4">
                <CardHeader
                    title="イベントを作成"
                    description="名前だけで作成できます。日時や場所は、招待メールを送る前に設定してください。"
                />
                <form onSubmit={handleEventCreate} className="mt-5 space-y-5">
                    <Field label="イベント名" required>
                        <Input
                            type="text"
                            required
                            value={eventForm.name}
                            onChange={(event) => handleEventFormChange('name', event.target.value)}
                            placeholder="例: 新入生歓迎会"
                        />
                    </Field>
                    <Field label="説明">
                        <Textarea
                            value={eventForm.description}
                            onChange={(event) => handleEventFormChange('description', event.target.value)}
                            rows={3}
                        />
                    </Field>
                    <div className="grid gap-5 sm:grid-cols-2">
                        <Field label="場所">
                            <Input
                                type="text"
                                value={eventForm.place}
                                onChange={(event) => handleEventFormChange('place', event.target.value)}
                            />
                        </Field>
                        <Field label="地図のURL">
                            <Input
                                type="url"
                                value={eventForm.mapUrl}
                                onChange={(event) => handleEventFormChange('mapUrl', event.target.value)}
                                placeholder="https://"
                            />
                        </Field>
                        <Field label="開始日時">
                            <Input
                                type="datetime-local"
                                value={eventForm.startsAt}
                                onChange={(event) => handleEventFormChange('startsAt', event.target.value)}
                            />
                        </Field>
                        <Field label="終了日時">
                            <Input
                                type="datetime-local"
                                value={eventForm.endsAt}
                                onChange={(event) => handleEventFormChange('endsAt', event.target.value)}
                            />
                        </Field>
                        <Field label="回答期限">
                            <Input
                                type="datetime-local"
                                value={eventForm.registrationEndsAt}
                                onChange={(event) => handleEventFormChange('registrationEndsAt', event.target.value)}
                            />
                        </Field>
                    </div>
                    <Checkbox
                        checked={eventForm.allowVisitorListSharing}
                        onChange={(event) => handleEventFormChange('allowVisitorListSharing', event.target.checked)}
                    >
                        出席者同士で、出席者の一覧（氏名）を閲覧できるようにする
                    </Checkbox>
                    <div className="flex flex-wrap items-center gap-4">
                        <Button type="submit" disabled={eventSaveState === 'saving' || eventSaveState === 'saved'}>
                            {eventSaveState === 'saving' ? '作成中…' : 'イベントを作成'}
                        </Button>
                        <div role="status">
                            {eventSaveState === 'saved' && <Message tone="success">作成しました。管理画面を開きます…</Message>}
                            {eventSaveState === 'error' && <Message tone="error">イベントを作成できませんでした</Message>}
                        </div>
                    </div>
                </form>
            </Card>

            <Card as="section">
                <CardHeader
                    title={`グループ管理者（${admins.length} 名）`}
                    description="グループ管理者は、グループの設定とイベントの作成ができます。"
                />
                <ul className="mt-3 divide-y">
                    {admins.map((admin) => (
                        <li key={admin.id} className="flex items-center justify-between gap-4 py-3">
                            <div className="min-w-0">
                                <p className="font-bold wrap-anywhere">
                                    {admin.name}
                                    {admin.role === 'owner' && <Badge className="ml-2">オーナー</Badge>}
                                </p>
                                <p className="text-sm text-muted-foreground wrap-anywhere">{admin.email}</p>
                            </div>
                            {admin.role !== 'owner' && (
                                <Button
                                    variant="danger"
                                    size="xs"
                                    aria-label={`${admin.name} さんを管理者から外す`}
                                    onClick={() => void handleAdminRemove(admin)}
                                    disabled={adminSaveState === 'saving'}
                                >
                                    管理者から外す
                                </Button>
                            )}
                        </li>
                    ))}
                </ul>
                <form onSubmit={handleAdminAdd} className="mt-3 flex flex-col gap-3 border-t pt-5 sm:flex-row sm:items-end">
                    <Field label="追加する人のメールアドレス" className="flex-1">
                        <Input
                            type="email"
                            required
                            value={newAdminEmail}
                            onChange={(event) => setNewAdminEmail(event.target.value)}
                            placeholder="user@example.com"
                        />
                    </Field>
                    <Button type="submit" variant="secondary" disabled={adminSaveState === 'saving'}>
                        {adminSaveState === 'saving' ? '処理中…' : '管理者に追加'}
                    </Button>
                </form>
                <div role="status">
                    {adminSaveState === 'saved' && <Message tone="success" className="mt-3">{adminMessage}</Message>}
                    {adminSaveState === 'error' && <Message tone="error" className="mt-3">{adminMessage}</Message>}
                </div>
            </Card>

            <Card as="section">
                <CardHeader title="グループの情報" />
                <form onSubmit={handleGroupSave} className="mt-5 space-y-5">
                    <Field label="グループ名" required>
                        <Input
                            type="text"
                            required
                            value={groupName}
                            onChange={(event) => setGroupName(event.target.value)}
                        />
                    </Field>
                    <Field label="概要">
                        <Textarea
                            value={groupDescription}
                            onChange={(event) => setGroupDescription(event.target.value)}
                            rows={3}
                        />
                    </Field>
                    <div className="flex flex-wrap items-center gap-4">
                        <Button type="submit" variant="secondary" disabled={groupSaveState === 'saving'}>
                            {groupSaveState === 'saving' ? '保存中…' : '変更を保存'}
                        </Button>
                        <div role="status">
                            {groupSaveState === 'saved' && <Message tone="success">保存しました</Message>}
                            {groupSaveState === 'error' && <Message tone="error">保存できませんでした</Message>}
                        </div>
                    </div>
                </form>
            </Card>
        </Page>
    );
}
