// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-FileCopyrightText: 2026 Yu Yokoyama <25w6105e@shinshu-u.ac.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useMemo, useState } from 'react';

import Breadcrumbs from '@/components/breadcrumbs';

export type AttendanceStatus = 'PRESENCE' | 'PRESENCE_PARTIALLY' | 'ABSENCE' | 'UNANSWERED';

export type EventPayload = {
    id: string;
    name: string;
    groupName: string;
    description: string | null;
    place?: string | null;
    mapUrl: string | null;
    allowVisitorListSharing: boolean;
    registrationEndsAt: string | null;
    startsAt: string | null;
    endsAt: string | null;
};

export type AttendancePayload = {
    status: AttendanceStatus;
    comment: string | null;
    updatedAt: string;
    /** 回答控えのメールを送信したか（メールのリンクから回答した場合のみ） */
    confirmationMailSent?: boolean;
};

export type ManageInfo = {
    isManager: boolean;
};


const attendanceOptions: Array<{ value: AttendanceStatus; label: string; helper?: string }> = [
    { value: 'PRESENCE', label: '出席' },
    { value: 'PRESENCE_PARTIALLY', label: '遅刻・早退', helper: '一部参加' },
    { value: 'ABSENCE', label: '欠席' },
    { value: 'UNANSWERED', label: '未回答', helper: 'あとで回答する' },
];

function formatDateTime(value: string | null): string {
    if (!value) return '未定';
    const date = new Date(value);
    return new Intl.DateTimeFormat('ja-JP', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
    }).format(date);
}

export default function EventParticipantPage({
    groupId,
    eventId,
    initialEvent,
    initialAttendance,
    initialManageInfo,
    onAttendanceSave,
    showReceptionCode,
}: {
    groupId: string;
    eventId: string;
    initialEvent: EventPayload;
    initialAttendance: AttendancePayload | null;
    initialManageInfo: ManageInfo;
    showReceptionCode: boolean;
    onAttendanceSave: (groupId: string, eventId: string, status: AttendanceStatus, comment: string) => Promise<AttendancePayload | null>;
}) {
    const [event] = useState<EventPayload>(initialEvent);
    const [attendance, setAttendance] = useState<AttendancePayload | null>(initialAttendance);
    const [manageInfo] = useState<ManageInfo>(initialManageInfo);

    const [comment, setComment] = useState(initialAttendance?.comment ?? '');
    const [selection, setSelection] = useState<AttendanceStatus>(initialAttendance?.status ?? 'UNANSWERED');
    const [isSaving, setIsSaving] = useState(false);
    const [saveMessage, setSaveMessage] = useState<string | null>(null);

    const registrationClosed = useMemo(() => {
        if (!event.registrationEndsAt) return false;
        return new Date(event.registrationEndsAt) < new Date();
    }, [event.registrationEndsAt]);

    const handleSave = async () => {
        if (!groupId || !eventId) return;
        setIsSaving(true);
        setSaveMessage(null);
        try {
            const updated = await onAttendanceSave(groupId, eventId, selection, comment);
            if (!updated) {
                setSaveMessage('更新に失敗しました');
                return;
            }

            setAttendance(updated);
            setSelection(updated.status);
            setComment(updated.comment ?? '');
            setSaveMessage(updated.confirmationMailSent ? '出欠を保存し、回答控えのメールを送信しました' : '出欠を保存しました');
        } catch (e) {
            console.error(e);
            setSaveMessage('更新に失敗しました');
        } finally {
            setIsSaving(false);
        }
    };

    return (
        <div className="min-h-screen bg-gray-50">
            <div className="mx-auto max-w-5xl px-4 py-10">
                <header className="mb-8">
                    {/* 出欠登録用トークンではマイページなどを利用できないため、リンクを表示しない */}
                    {showReceptionCode ? (
                        <Breadcrumbs
                            items={[
                                { label: 'マイページ', href: '/mypage' },
                                { label: event.groupName, href: `/event/${groupId}` },
                                { label: event.name },
                            ]}
                        />
                    ) : (
                        <p className="text-sm text-gray-500">{event.groupName}</p>
                    )}
                    <div className="flex flex-wrap items-center gap-3 justify-between">
                        <h1 className="mt-2 text-3xl font-semibold text-gray-900">{event.name}</h1>
                        {manageInfo.isManager && (
                            <Link
                                href={`/event/${groupId}/${eventId}/manage`}
                                className="rounded-md border border-gray-200 bg-white px-3 py-2 text-sm font-medium text-gray-700 shadow-sm hover:border-gray-300"
                            >
                                管理ダッシュボードへ
                            </Link>
                        )}
                    </div>
                    {event.description && (
                        <p className="mt-2 text-gray-700 whitespace-pre-wrap">{event.description}</p>
                    )}
                </header>

                <section className="grid gap-4 md:grid-cols-2 mb-8">
                    <div className="rounded-lg bg-white p-4 shadow-sm border border-gray-100">
                        <p className="text-sm text-gray-500">日時</p>
                        <p className="mt-1 text-lg text-gray-900">{formatDateTime(event.startsAt)}
                            {event.endsAt ? ` 〜 ${formatDateTime(event.endsAt)}` : ''}</p>
                        {event.registrationEndsAt && (
                            <p className="mt-1 text-sm text-gray-600">回答期限: {formatDateTime(event.registrationEndsAt)}</p>
                        )}
                    </div>
                    <div className="rounded-lg bg-white p-4 shadow-sm border border-gray-100">
                        <p className="text-sm text-gray-500">場所</p>
                        <p className="mt-1 text-lg text-gray-900">{event.place || '未設定'}</p>
                        {event.mapUrl && (
                            <a className="mt-2 inline-flex text-sm text-blue-600 hover:underline" href={event.mapUrl} target="_blank" rel="noreferrer">
                                地図を開く
                            </a>
                        )}
                    </div>
                </section>

                <section className="rounded-lg bg-white p-6 shadow-sm border border-gray-100">
                    <div className="flex items-center justify-between flex-wrap gap-3">
                        <div>
                            <h2 className="text-xl font-semibold text-gray-900">出欠を回答する</h2>
                            {registrationClosed && (
                                <p className="text-sm text-red-600 mt-1">回答期限を過ぎています。更新はできません。</p>
                            )}
                        </div>
                        {attendance && (
                            <p className="text-sm text-gray-500">最終更新: {formatDateTime(attendance.updatedAt)}</p>
                        )}
                    </div>

                    <div className="mt-6 grid gap-3 md:grid-cols-2">
                        {attendanceOptions.map((option) => (
                            <button
                                key={option.value}
                                type="button"
                                onClick={() => setSelection(option.value)}
                                disabled={registrationClosed || isSaving}
                                className={`w-full rounded-lg border px-4 py-3 text-left transition focus:outline-none ${
                                    selection === option.value
                                        ? 'border-blue-500 bg-blue-50 text-blue-700'
                                        : 'border-gray-200 bg-white text-gray-800 hover:border-gray-300'
                                } ${registrationClosed ? 'opacity-60 cursor-not-allowed' : ''}`}
                            >
                                <div className="flex items-center justify-between">
                                    <span className="text-base font-medium">{option.label}</span>
                                    <span className={`h-4 w-4 rounded-full border ${selection === option.value ? 'border-blue-600 bg-blue-600' : 'border-gray-300 bg-white'}`}></span>
                                </div>
                                {option.helper && <p className="text-sm text-gray-500 mt-1">{option.helper}</p>}
                            </button>
                        ))}
                    </div>

                    <div className="mt-6">
                        <label className="block text-sm font-medium text-gray-700">補足・コメント (任意)</label>
                        <textarea
                            value={comment}
                            onChange={(e) => setComment(e.target.value)}
                            rows={4}
                            disabled={registrationClosed || isSaving}
                            className="mt-2 w-full rounded-md border border-gray-300 px-3 py-2 shadow-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500 disabled:cursor-not-allowed disabled:bg-gray-100 text-gray-900 disabled:text-gray-500 placeholder-gray-400"
                            placeholder="例: 仕事の都合で30分ほど遅れます"
                        />
                    </div>

                    <div className="mt-6 flex flex-wrap items-center gap-3">
                        <button
                            type="button"
                            onClick={handleSave}
                            disabled={registrationClosed || isSaving}
                            className="inline-flex items-center justify-center rounded-md bg-blue-600 px-5 py-2 text-white shadow-sm transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
                        >
                            {isSaving ? '保存中...' : '保存する'}
                        </button>
                        {saveMessage && <span className="text-sm text-gray-700">{saveMessage}</span>}
                    </div>
                </section>

                {event.allowVisitorListSharing && showReceptionCode && attendance && (
                    <section className="mt-6 rounded-lg bg-white p-6 shadow-sm border border-gray-100">
                        <h2 className="text-lg font-semibold text-gray-900">出席者の一覧</h2>
                        {attendance.status === 'PRESENCE' || attendance.status === 'PRESENCE_PARTIALLY' ? (
                            <Link
                                href={`/event/${groupId}/${eventId}/attendees`}
                                className="mt-2 inline-flex text-sm text-blue-600 hover:underline"
                            >
                                出席者の一覧を見る
                            </Link>
                        ) : (
                            <p className="mt-2 text-sm text-gray-600">
                                このイベントでは出席者の一覧が共有されます。出席と回答すると閲覧できます。
                            </p>
                        )}
                    </section>
                )}

                {/* ログイン中の参加者のみ（出欠登録用トークンでは表示しない） */}
                {showReceptionCode && attendance && attendance.status !== 'ABSENCE' && (
                    <section className="mt-6 rounded-lg bg-white p-6 shadow-sm border border-gray-100">
                        <h2 className="text-lg font-semibold text-gray-900">受付用QRコード</h2>
                        <p className="mt-1 text-sm text-gray-600">当日の受付でこのQRコードを提示してください。</p>
                        <Image
                            src={`/api/events/${groupId}/${eventId}/reception-code`}
                            alt="受付用QRコード"
                            width={220}
                            height={220}
                            unoptimized
                            className="mt-4 rounded-md border border-gray-200 bg-white"
                        />
                    </section>
                )}
            </div>
        </div>
    );
}
