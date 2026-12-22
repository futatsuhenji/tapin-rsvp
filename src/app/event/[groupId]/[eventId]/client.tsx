// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-FileCopyrightText: 2026 Yu Yokoyama <25w6105e@shinshu-u.ac.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useMemo, useState } from 'react';

import Breadcrumbs from '@/components/breadcrumbs';
import { Page } from '@/components/page';
import { Button, ButtonLink } from '@/components/ui/button';
import { Card, StatCard } from '@/components/ui/card';
import { Field, Textarea } from '@/components/ui/form';
import { Message } from '@/components/ui/message';
import { ATTENDANCE_LABELS } from '@/utils/attendanceLabels';
import { formatDateTime } from '@/utils/dateTime';

import type { AttendanceType } from '@/db/enums';

export type AttendanceStatus = AttendanceType;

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


const attendanceOptions: Array<{ value: AttendanceStatus; helper?: string }> = [
    { value: 'PRESENCE' },
    { value: 'PRESENCE_PARTIALLY', helper: '一部参加' },
    { value: 'ABSENCE' },
    { value: 'UNANSWERED', helper: 'あとで回答する' },
];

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
        <Page width="5xl">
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
                        <ButtonLink href={`/event/${groupId}/${eventId}/manage`} size="sm">
                            管理ダッシュボードへ
                        </ButtonLink>
                    )}
                </div>
                {event.description && (
                    <p className="mt-2 text-gray-700 whitespace-pre-wrap">{event.description}</p>
                )}
            </header>

            <section className="grid gap-4 md:grid-cols-2 mb-8">
                <StatCard
                    label="日時"
                    value={[
                        formatDateTime(event.startsAt, '未定'),
                        event.endsAt ? ` 〜 ${formatDateTime(event.endsAt)}` : '',
                    ].join('')}
                    valueClassName="text-lg font-normal"
                >
                    {event.registrationEndsAt && `回答期限: ${formatDateTime(event.registrationEndsAt)}`}
                </StatCard>
                <StatCard label="場所" value={event.place || '未設定'} valueClassName="text-lg font-normal">
                    {event.mapUrl && (
                        <a className="text-blue-600 hover:underline" href={event.mapUrl} target="_blank" rel="noreferrer">
                            地図を開く
                        </a>
                    )}
                </StatCard>
            </section>

            <Card as="section">
                <div className="flex items-center justify-between flex-wrap gap-3">
                    <div>
                        <h2 className="text-xl font-semibold text-gray-900">出欠を回答する</h2>
                        {registrationClosed && (
                            <Message tone="error" className="mt-1">回答期限を過ぎています。更新はできません。</Message>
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
                                <span className="text-base font-medium">{ATTENDANCE_LABELS[option.value]}</span>
                                <span className={`h-4 w-4 rounded-full border ${selection === option.value ? 'border-blue-600 bg-blue-600' : 'border-gray-300 bg-white'}`}></span>
                            </div>
                            {option.helper && <p className="text-sm text-gray-500 mt-1">{option.helper}</p>}
                        </button>
                    ))}
                </div>

                <Field label="補足・コメント (任意)" className="mt-6">
                    <Textarea
                        value={comment}
                        onChange={(e) => setComment(e.target.value)}
                        rows={4}
                        disabled={registrationClosed || isSaving}
                        placeholder="例: 仕事の都合で30分ほど遅れます"
                    />
                </Field>

                <div className="mt-6 flex flex-wrap items-center gap-3">
                    <Button onClick={handleSave} disabled={registrationClosed || isSaving}>
                        {isSaving ? '保存中...' : '保存する'}
                    </Button>
                    {saveMessage && <Message>{saveMessage}</Message>}
                </div>
            </Card>

            {event.allowVisitorListSharing && showReceptionCode && attendance && (
                <Card as="section" className="mt-6">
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
                </Card>
            )}

            {/* ログイン中の参加者のみ（出欠登録用トークンでは表示しない） */}
            {showReceptionCode && attendance && attendance.status !== 'ABSENCE' && (
                <Card as="section" className="mt-6">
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
                </Card>
            )}
        </Page>
    );
}
