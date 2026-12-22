// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';

import Breadcrumbs from '@/components/breadcrumbs';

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

type SaveState = 'idle' | 'saving' | 'saved' | 'error';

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

    return (
        <div className="min-h-screen bg-gray-50">
            <div className="mx-auto max-w-6xl px-4 py-10 space-y-8">
                <Breadcrumbs
                    items={[
                        { label: 'マイページ', href: '/mypage' },
                        { label: group.name, href: `/event/${groupId}` },
                        { label: 'グループ管理' },
                    ]}
                />
                <header className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
                    <div>
                        <p className="text-sm text-gray-500">グループ管理</p>
                        <h1 className="text-3xl font-semibold text-gray-900">{group.name}</h1>
                    </div>
                    <Link
                        href={`/event/${groupId}`}
                        className="rounded-md border border-gray-200 bg-white px-3 py-2 text-sm font-medium text-gray-700 shadow-sm hover:border-gray-300"
                    >
                        イベント一覧を表示
                    </Link>
                </header>

                <section className="grid gap-4 md:grid-cols-2">
                    <div className="rounded-lg border border-gray-200 bg-white p-6 shadow-sm">
                        <div className="flex items-center justify-between mb-4">
                            <h2 className="text-lg font-semibold text-gray-900">グループ情報</h2>
                            <span className="text-sm text-gray-500">所有者: {group.ownerName ?? group.ownerEmail ?? group.ownerId}</span>
                        </div>
                        <div className="space-y-4">
                            <div>
                                <label className="block text-sm font-medium text-gray-700">グループ名</label>
                                <input
                                    type="text"
                                    value={groupName}
                                    onChange={(e) => setGroupName(e.target.value)}
                                    className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-gray-900 shadow-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                                />
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-gray-700">概要</label>
                                <textarea
                                    value={groupDescription}
                                    onChange={(e) => setGroupDescription(e.target.value)}
                                    rows={3}
                                    className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-gray-900 shadow-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                                />
                            </div>
                            <button
                                type="button"
                                onClick={handleGroupSave}
                                disabled={groupSaveState === 'saving'}
                                className="inline-flex items-center justify-center rounded-md bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
                            >
                                {groupSaveState === 'saving' ? '保存中…' : '保存する'}
                            </button>
                            {groupSaveState === 'saved' && <p className="text-sm text-emerald-600">保存しました</p>}
                            {groupSaveState === 'error' && <p className="text-sm text-red-600">保存に失敗しました</p>}
                        </div>
                    </div>

                    <div className="rounded-lg border border-gray-200 bg-white p-6 shadow-sm">
                        <div className="flex items-center justify-between mb-4">
                            <h2 className="text-lg font-semibold text-gray-900">グループ管理者</h2>
                            <span className="text-sm text-gray-500">{admins.length} 名</span>
                        </div>
                        <div className="space-y-3">
                            <div className="flex flex-col gap-2">
                                <label className="text-sm font-medium text-gray-700">メールアドレスを追加</label>
                                <div className="flex flex-col gap-2 sm:flex-row">
                                    <input
                                        type="email"
                                        value={newAdminEmail}
                                        onChange={(e) => setNewAdminEmail(e.target.value)}
                                        className="flex-1 rounded-md border border-gray-300 px-3 py-2 text-gray-900 shadow-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                                        placeholder="user@example.com"
                                    />
                                    <button
                                        type="button"
                                        onClick={handleAdminAdd}
                                        disabled={adminSaveState === 'saving'}
                                        className="sm:w-auto w-full rounded-md bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
                                    >
                                        追加
                                    </button>
                                </div>
                                {adminSaveState === 'error' && <p className="text-sm text-red-600">追加に失敗しました</p>}
                                {adminSaveState === 'saved' && <p className="text-sm text-emerald-600">追加しました</p>}
                            </div>

                            <div className="divide-y divide-gray-200 rounded-md border border-gray-200">
                                {admins.map((admin) => (
                                    <div key={admin.id} className="flex items-center justify-between px-4 py-3">
                                        <div>
                                            <p className="text-sm font-semibold text-gray-900">{admin.name}</p>
                                            <p className="text-xs text-gray-600">{admin.email}</p>
                                            <p className="text-xs text-gray-500">{admin.role === 'owner' ? 'オーナー' : '管理者'}</p>
                                        </div>
                                        {admin.role !== 'owner' && (
                                            <button
                                                type="button"
                                                onClick={() => handleAdminRemove(admin.id)}
                                                disabled={adminSaveState === 'saving'}
                                                className="text-sm text-red-600 hover:text-red-700"
                                            >
                                                削除
                                            </button>
                                        )}
                                    </div>
                                ))}
                            </div>
                        </div>
                    </div>
                </section>

                <section className="rounded-lg border border-gray-200 bg-white p-6 shadow-sm">
                    <div className="flex items-center justify-between mb-4">
                        <h2 className="text-lg font-semibold text-gray-900">イベント作成</h2>
                        <span className="text-sm text-gray-500">所有者: {group.ownerName ?? group.ownerEmail ?? group.ownerId}</span>
                    </div>
                    <div className="grid gap-4 md:grid-cols-2">
                        <Field label="イベント名" required>
                            <input
                                type="text"
                                value={eventForm.name}
                                onChange={(e) => setEventForm((previous) => ({ ...previous, name: e.target.value }))}
                                className="w-full rounded-md border border-gray-300 px-3 py-2 text-gray-900 shadow-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                            />
                        </Field>
                        <Field label="場所">
                            <input
                                type="text"
                                value={eventForm.place}
                                onChange={(e) => setEventForm((previous) => ({ ...previous, place: e.target.value }))}
                                className="w-full rounded-md border border-gray-300 px-3 py-2 text-gray-900 shadow-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                            />
                        </Field>
                        <Field label="説明">
                            <textarea
                                value={eventForm.description}
                                onChange={(e) => setEventForm((previous) => ({ ...previous, description: e.target.value }))}
                                rows={3}
                                className="w-full rounded-md border border-gray-300 px-3 py-2 text-gray-900 shadow-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                            />
                        </Field>
                        <Field label="地図URL">
                            <input
                                type="url"
                                value={eventForm.mapUrl}
                                onChange={(e) => setEventForm((previous) => ({ ...previous, mapUrl: e.target.value }))}
                                className="w-full rounded-md border border-gray-300 px-3 py-2 text-gray-900 shadow-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                                placeholder="https://"
                            />
                        </Field>
                        <Field label="開始日時">
                            <input
                                type="datetime-local"
                                value={eventForm.startsAt}
                                onChange={(e) => setEventForm((previous) => ({ ...previous, startsAt: e.target.value }))}
                                className="w-full rounded-md border border-gray-300 px-3 py-2 text-gray-900 shadow-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                            />
                        </Field>
                        <Field label="終了日時">
                            <input
                                type="datetime-local"
                                value={eventForm.endsAt}
                                onChange={(e) => setEventForm((previous) => ({ ...previous, endsAt: e.target.value }))}
                                className="w-full rounded-md border border-gray-300 px-3 py-2 text-gray-900 shadow-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                            />
                        </Field>
                        <Field label="回答期限">
                            <input
                                type="datetime-local"
                                value={eventForm.registrationEndsAt}
                                onChange={(e) => setEventForm((previous) => ({ ...previous, registrationEndsAt: e.target.value }))}
                                className="w-full rounded-md border border-gray-300 px-3 py-2 text-gray-900 shadow-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                            />
                        </Field>
                        <Field label="参加者リスト共有">
                            <label className="inline-flex items-center gap-2 text-gray-800">
                                <input
                                    type="checkbox"
                                    checked={eventForm.allowVisitorListSharing}
                                    onChange={(e) => setEventForm((previous) => ({ ...previous, allowVisitorListSharing: e.target.checked }))}
                                    className="h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                                />
                                <span>参加者同士でリストを閲覧可能にする</span>
                            </label>
                        </Field>
                    </div>
                    <div className="mt-4 flex items-center gap-3">
                        <button
                            type="button"
                            onClick={handleEventCreate}
                            disabled={eventSaveState === 'saving'}
                            className="rounded-md bg-blue-600 px-5 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
                        >
                            {eventSaveState === 'saving' ? '作成中…' : 'イベントを作成'}
                        </button>
                        {eventSaveState === 'saved' && <span className="text-sm text-emerald-600">作成しました</span>}
                        {eventSaveState === 'error' && <span className="text-sm text-red-600">作成に失敗しました</span>}
                    </div>
                </section>
            </div>
        </div>
    );
}

function Field({ label, required, children }: { label: string; required?: boolean; children: React.ReactNode }) {
    return (
        <label className="block text-sm text-gray-800">
            <div className="mb-1 font-medium">
                {label}
                {required && <span className="ml-1 text-red-600">*</span>}
            </div>
            {children}
        </label>
    );
}
