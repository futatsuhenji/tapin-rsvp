// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

import Breadcrumbs from '@/components/breadcrumbs';
import { Page, PageHeader } from '@/components/page';
import { Button, ButtonLink } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { Checkbox, Field, Input, Textarea } from '@/components/ui/form';
import { Message } from '@/components/ui/message';

import type { SaveState } from '@/utils/uiState';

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

    const handleGroupSave = async () => {
        setGroupSaveState('saving');
        try {
            const updated = await actions.updateGroup(groupId, groupName, groupDescription);
            setGroup(updated);
            setGroupSaveState('saved');
        } catch (e) {
            console.error(e);
            setGroupSaveState('error');
        } finally {
            setTimeout(() => setGroupSaveState('idle'), 1200);
        }
    };

    const handleAdminAdd = async () => {
        if (!groupId || !newAdminEmail.trim()) return;
        setAdminSaveState('saving');
        try {
            const administrator = await actions.addAdministrator(groupId, newAdminEmail.trim());
            setAdmins((previous) => [...previous, administrator]);
            setNewAdminEmail('');
            setAdminSaveState('saved');
        } catch (e) {
            console.error(e);
            setAdminSaveState('error');
        } finally {
            setTimeout(() => setAdminSaveState('idle'), 1200);
        }
    };

    const handleAdminRemove = async (userId: string) => {
        setAdminSaveState('saving');
        try {
            await actions.removeAdministrator(groupId, userId);
            setAdmins((previous) => previous.filter((admin) => admin.id !== userId));
            setAdminSaveState('saved');
        } catch (e) {
            console.error(e);
            setAdminSaveState('error');
        } finally {
            setTimeout(() => setAdminSaveState('idle'), 1200);
        }
    };

    const handleEventCreate = async () => {
        setEventSaveState('saving');
        try {
            const createdId = await actions.createEvent(groupId, eventForm);
            setEventSaveState('saved');
            router.push(`/event/${groupId}/${createdId}/manage`);
        } catch (e) {
            console.error(e);
            setEventSaveState('error');
        } finally {
            setTimeout(() => setEventSaveState('idle'), 1200);
        }
    };

    const handleEventFormChange = <K extends keyof EventForm>(key: K, value: EventForm[K]) => {
        setEventForm((previous) => ({ ...previous, [key]: value }));
    };

    const ownerLabel = `所有者: ${group.ownerName ?? group.ownerEmail ?? group.ownerId}`;

    return (
        <Page width="6xl" className="space-y-8">
            <Breadcrumbs
                items={[
                    { label: 'マイページ', href: '/mypage' },
                    { label: group.name, href: `/event/${groupId}` },
                    { label: 'グループ管理' },
                ]}
            />
            <PageHeader
                label="グループ管理"
                title={group.name}
                actions={<ButtonLink href={`/event/${groupId}`} size="sm">イベント一覧を表示</ButtonLink>}
            />

            <section className="grid gap-4 md:grid-cols-2">
                <Card>
                    <CardHeader title="グループ情報" className="mb-4">
                        <span className="text-sm text-gray-500">{ownerLabel}</span>
                    </CardHeader>
                    <div className="space-y-4">
                        <Field label="グループ名">
                            <Input type="text" value={groupName} onChange={(e) => setGroupName(e.target.value)} />
                        </Field>
                        <Field label="概要">
                            <Textarea
                                value={groupDescription}
                                onChange={(e) => setGroupDescription(e.target.value)}
                                rows={3}
                            />
                        </Field>
                        <Button onClick={handleGroupSave} disabled={groupSaveState === 'saving'}>
                            {groupSaveState === 'saving' ? '保存中…' : '保存する'}
                        </Button>
                        {groupSaveState === 'saved' && <Message tone="success">保存しました</Message>}
                        {groupSaveState === 'error' && <Message tone="error">保存に失敗しました</Message>}
                    </div>
                </Card>

                <Card>
                    <CardHeader title="グループ管理者" className="mb-4">
                        <span className="text-sm text-gray-500">{admins.length} 名</span>
                    </CardHeader>
                    <div className="space-y-3">
                        <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
                            <Field label="メールアドレスを追加" className="flex-1">
                                <Input
                                    type="email"
                                    value={newAdminEmail}
                                    onChange={(e) => setNewAdminEmail(e.target.value)}
                                    placeholder="user@example.com"
                                />
                            </Field>
                            <Button onClick={handleAdminAdd} disabled={adminSaveState === 'saving'}>追加</Button>
                        </div>
                        {adminSaveState === 'error' && <Message tone="error">追加に失敗しました</Message>}
                        {adminSaveState === 'saved' && <Message tone="success">追加しました</Message>}

                        <div className="divide-y divide-gray-200 rounded-md border border-gray-200">
                            {admins.map((admin) => (
                                <div key={admin.id} className="flex items-center justify-between px-4 py-3">
                                    <div>
                                        <p className="text-sm font-semibold text-gray-900">{admin.name}</p>
                                        <p className="text-xs text-gray-600">{admin.email}</p>
                                        <p className="text-xs text-gray-500">{admin.role === 'owner' ? 'オーナー' : '管理者'}</p>
                                    </div>
                                    {admin.role !== 'owner' && (
                                        <Button
                                            variant="danger"
                                            size="xs"
                                            onClick={() => handleAdminRemove(admin.id)}
                                            disabled={adminSaveState === 'saving'}
                                        >
                                            削除
                                        </Button>
                                    )}
                                </div>
                            ))}
                        </div>
                    </div>
                </Card>
            </section>

            <Card as="section">
                <CardHeader title="イベント作成" className="mb-4">
                    <span className="text-sm text-gray-500">{ownerLabel}</span>
                </CardHeader>
                <div className="grid gap-4 md:grid-cols-2">
                    <Field label="イベント名" required>
                        <Input
                            type="text"
                            value={eventForm.name}
                            onChange={(e) => handleEventFormChange('name', e.target.value)}
                        />
                    </Field>
                    <Field label="場所">
                        <Input
                            type="text"
                            value={eventForm.place}
                            onChange={(e) => handleEventFormChange('place', e.target.value)}
                        />
                    </Field>
                    <Field label="説明">
                        <Textarea
                            value={eventForm.description}
                            onChange={(e) => handleEventFormChange('description', e.target.value)}
                            rows={3}
                        />
                    </Field>
                    <Field label="地図URL">
                        <Input
                            type="url"
                            value={eventForm.mapUrl}
                            onChange={(e) => handleEventFormChange('mapUrl', e.target.value)}
                            placeholder="https://"
                        />
                    </Field>
                    <Field label="開始日時">
                        <Input
                            type="datetime-local"
                            value={eventForm.startsAt}
                            onChange={(e) => handleEventFormChange('startsAt', e.target.value)}
                        />
                    </Field>
                    <Field label="終了日時">
                        <Input
                            type="datetime-local"
                            value={eventForm.endsAt}
                            onChange={(e) => handleEventFormChange('endsAt', e.target.value)}
                        />
                    </Field>
                    <Field label="回答期限">
                        <Input
                            type="datetime-local"
                            value={eventForm.registrationEndsAt}
                            onChange={(e) => handleEventFormChange('registrationEndsAt', e.target.value)}
                        />
                    </Field>
                    <Field as="div" label="参加者リスト共有">
                        <Checkbox
                            checked={eventForm.allowVisitorListSharing}
                            onChange={(e) => handleEventFormChange('allowVisitorListSharing', e.target.checked)}
                        >
                            参加者同士でリストを閲覧可能にする
                        </Checkbox>
                    </Field>
                </div>
                <div className="mt-4 flex items-center gap-3">
                    <Button onClick={handleEventCreate} disabled={eventSaveState === 'saving'}>
                        {eventSaveState === 'saving' ? '作成中…' : 'イベントを作成'}
                    </Button>
                    {eventSaveState === 'saved' && <Message tone="success">作成しました</Message>}
                    {eventSaveState === 'error' && <Message tone="error">作成に失敗しました</Message>}
                </div>
            </Card>
        </Page>
    );
}
