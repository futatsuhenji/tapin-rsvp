// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-FileCopyrightText: 2026 Yu Yokoyama <25w6105e@shinshu-u.ac.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import Image from 'next/image';
import { useMemo, useState } from 'react';

import WalletButtons from './_components/walletButtons';
import Breadcrumbs from '@/components/breadcrumbs';
import { Page } from '@/components/page';
import { Button, ButtonLink } from '@/components/ui/button';
import { Card, Fact, Facts } from '@/components/ui/card';
import { Field, Textarea } from '@/components/ui/form';
import { Alert, Message } from '@/components/ui/message';
import { ATTENDANCE_LABELS } from '@/utils/attendanceLabels';
import { cn } from '@/lib/utils';
import { formatDateTime } from '@/utils/dateTime';
import { buildLoginPath } from '@/utils/loginPath';

import type { AttendanceType } from '@/db/enums';
import type { FormEvent, ReactNode } from 'react';
import type { AvailableWallets } from './_components/walletButtons';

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
    { value: 'PRESENCE_PARTIALLY', helper: '途中からの参加や、途中での退出' },
    { value: 'ABSENCE' },
    { value: 'UNANSWERED', helper: 'あとで回答する' },
];

// eslint-disable-next-line sonarjs/cognitive-complexity
export default function EventParticipantPage({
    groupId,
    eventId,
    initialEvent,
    initialAttendance,
    initialManageInfo,
    onAttendanceSave,
    showReceptionCode,
    timetable,
    isAttendancePending,
    scheduleSection,
    surveySection,
    wallets,
}: {
    groupId: string;
    eventId: string;
    initialEvent: EventPayload;
    initialAttendance: AttendancePayload | null;
    initialManageInfo: ManageInfo;
    showReceptionCode: boolean;
    /** 当日のタイムテーブル */
    timetable: ReactNode;
    /** 日程が決まるまで、出欠の回答を受け付けないか */
    isAttendancePending: boolean;
    /** 日程調整への回答の案内（サーバーで描画したもの） */
    scheduleSection?: ReactNode;
    /** 回答できるアンケートの案内（サーバーで描画したもの） */
    surveySection?: ReactNode;
    wallets: AvailableWallets;
    onAttendanceSave: (groupId: string, eventId: string, status: AttendanceStatus, comment: string) => Promise<AttendancePayload | null>;
}) {
    const [event] = useState<EventPayload>(initialEvent);
    const [attendance, setAttendance] = useState<AttendancePayload | null>(initialAttendance);
    const [manageInfo] = useState<ManageInfo>(initialManageInfo);

    const [comment, setComment] = useState(initialAttendance?.comment ?? '');
    const [selection, setSelection] = useState<AttendanceStatus>(initialAttendance?.status ?? 'UNANSWERED');
    const [isSaving, setIsSaving] = useState(false);
    const [saveMessage, setSaveMessage] = useState<{ ok: boolean; text: string } | null>(null);

    const registrationClosed = useMemo(() => {
        if (!event.registrationEndsAt) return false;
        return new Date(event.registrationEndsAt) < new Date();
    }, [event.registrationEndsAt]);

    const handleSave = async (submitEvent: FormEvent) => {
        submitEvent.preventDefault();
        if (!groupId || !eventId) return;
        setIsSaving(true);
        setSaveMessage(null);
        try {
            const updated = await onAttendanceSave(groupId, eventId, selection, comment);
            if (!updated) {
                setSaveMessage({ ok: false, text: '回答を保存できませんでした。時間をおいてもう一度お試しください。' });
                return;
            }

            setAttendance(updated);
            setSelection(updated.status);
            setComment(updated.comment ?? '');
            setSaveMessage({
                ok: true,
                text: updated.confirmationMailSent ? '回答を保存し、控えのメールを送信しました' : '回答を保存しました',
            });
        } catch (e) {
            console.error(e);
            setSaveMessage({ ok: false, text: '回答を保存できませんでした。時間をおいてもう一度お試しください。' });
        } finally {
            setIsSaving(false);
        }
    };

    const eventPath = `/event/${groupId}/${eventId}`;
    const isAttending = attendance?.status === 'PRESENCE' || attendance?.status === 'PRESENCE_PARTIALLY';

    return (
        <Page width="2xl">
            <header>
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
                    <p className="text-sm text-muted-foreground">{event.groupName}</p>
                )}
                <h1 className="mt-3 text-3xl leading-tight font-bold wrap-anywhere">{event.name}</h1>
                {manageInfo.isManager && (
                    <ButtonLink href={`${eventPath}/manage`} size="sm" className="mt-3">このイベントを管理</ButtonLink>
                )}
                <Facts className="mt-6 border-y py-5 sm:grid-cols-2">
                    <Fact label="日時" value={formatDateTime(event.startsAt, '未定')}>
                        {event.endsAt && `${formatDateTime(event.endsAt)} まで`}
                    </Fact>
                    <Fact label="場所" value={event.place || '未設定'}>
                        {event.mapUrl && (
                            <a
                                className="text-primary underline underline-offset-4"
                                href={event.mapUrl}
                                target="_blank"
                                rel="noreferrer"
                            >
                                地図を開く
                            </a>
                        )}
                    </Fact>
                </Facts>
                {event.description && (
                    <p className="mt-5 leading-relaxed whitespace-pre-wrap wrap-anywhere">{event.description}</p>
                )}
            </header>

            {timetable}

            {/* 回答を締め切った後は、当日に使う受付用QRコードを先に表示する */}
            <div className={cn('mt-8 flex gap-6', registrationClosed ? 'flex-col-reverse' : 'flex-col')}>
                <div className="space-y-6">
                    {scheduleSection}

                    {!isAttendancePending && (attendance ? (
                        <Card as="section">
                            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                                <h2 className="text-xl font-bold">{registrationClosed ? 'あなたの回答' : '出欠を回答する'}</h2>
                                <p className="text-sm text-muted-foreground">
                                    {event.registrationEndsAt
                                        && `回答期限 ${formatDateTime(event.registrationEndsAt)}`}
                                </p>
                            </div>
                            {registrationClosed ? (
                                <ClosedAnswer attendance={attendance} />
                            ) : (
                                <form onSubmit={handleSave} className="mt-5">
                                    <fieldset disabled={isSaving}>
                                        <legend className="sr-only">出欠</legend>
                                        <div className="divide-y rounded-md border border-input">
                                            {attendanceOptions.map((option) => (
                                                <label
                                                    key={option.value}
                                                    className={cn(
                                                        'flex min-h-14 cursor-pointer items-center gap-3 px-4 py-3',
                                                        'first:rounded-t-md last:rounded-b-md hover:bg-muted',
                                                        'has-checked:bg-accent has-disabled:cursor-not-allowed',
                                                        'has-focus-visible:outline-2 has-focus-visible:outline-ring',
                                                    )}
                                                >
                                                    <input
                                                        type="radio"
                                                        name="attendance"
                                                        value={option.value}
                                                        checked={selection === option.value}
                                                        onChange={() => {
                                                            setSelection(option.value);
                                                            setSaveMessage(null);
                                                        }}
                                                        className="h-5 w-5 shrink-0 accent-primary outline-none"
                                                    />
                                                    <span>
                                                        <span className="font-bold">{ATTENDANCE_LABELS[option.value]}</span>
                                                        {option.helper && (
                                                            <span className="block text-sm text-muted-foreground">
                                                                {option.helper}
                                                            </span>
                                                        )}
                                                    </span>
                                                </label>
                                            ))}
                                        </div>

                                        <Field label="コメント（任意）" className="mt-6">
                                            <Textarea
                                                value={comment}
                                                onChange={(changeEvent) => {
                                                    setComment(changeEvent.target.value);
                                                    setSaveMessage(null);
                                                }}
                                                rows={3}
                                                maxLength={1000}
                                                placeholder="例: 仕事の都合で30分ほど遅れます"
                                            />
                                        </Field>
                                    </fieldset>

                                    <Button type="submit" size="lg" className="mt-6 w-full sm:w-auto" disabled={isSaving}>
                                        {isSaving ? '保存中…' : '回答を保存'}
                                    </Button>
                                    <div role="status">
                                        {saveMessage && (
                                            <Alert tone={saveMessage.ok ? 'success' : 'error'} className="mt-4">
                                                {saveMessage.text}
                                            </Alert>
                                        )}
                                    </div>
                                    {attendance.status !== 'UNANSWERED' && (
                                        <Message tone="muted" className="mt-4">
                                            現在の回答: {ATTENDANCE_LABELS[attendance.status]}（{formatDateTime(attendance.updatedAt)} 更新）
                                        </Message>
                                    )}
                                </form>
                            )}
                        </Card>
                    ) : (
                        <Card as="section">
                            <h2 className="text-xl font-bold">
                                {showReceptionCode ? 'このイベントの参加者として登録されていません' : '出欠を回答するには'}
                            </h2>
                            <p className="mt-2 leading-relaxed">
                                {showReceptionCode
                                    ? '参加する場合は、参加登録を行ってください。招待メールを受け取っている場合は、メールを受け取ったアドレスでログインしているか確認してください。'
                                    : '届いた招待メールのボタンから開くか、招待メールを受け取ったアドレスでログインしてください。'}
                            </p>
                            <ButtonLink
                                href={showReceptionCode ? `${eventPath}/register` : buildLoginPath(eventPath)}
                                variant="primary"
                                className="mt-5"
                            >
                                {showReceptionCode ? '参加登録へ進む' : 'ログイン'}
                            </ButtonLink>
                        </Card>
                    ))}

                    {surveySection}

                    {event.allowVisitorListSharing && showReceptionCode && attendance && (
                        <Card as="section">
                            <h2 className="text-lg font-bold">出席者の一覧</h2>
                            <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                                {isAttending
                                    ? 'このイベントでは、出席者同士で氏名の一覧を見られます。'
                                    : 'このイベントでは出席者の一覧が共有されます。出席と回答すると閲覧できます。'}
                            </p>
                            {isAttending && (
                                <ButtonLink href={`${eventPath}/attendees`} size="sm" className="mt-3">
                                    出席者の一覧を見る
                                </ButtonLink>
                            )}
                        </Card>
                    )}
                </div>

                {/* ログイン中の参加者のみ（出欠登録用トークンでは表示しない） */}
                {showReceptionCode && !isAttendancePending && attendance && attendance.status !== 'ABSENCE' && (
                    <Card as="section" className="flex flex-col items-center gap-5 sm:flex-row sm:items-start">
                        <Image
                            src={`/api/events/${groupId}/${eventId}/reception-code`}
                            alt="受付用QRコード"
                            width={220}
                            height={220}
                            unoptimized
                            className="shrink-0 rounded-md border bg-white"
                        />
                        <div className="self-start">
                            <h2 className="text-lg font-bold">受付用QRコード</h2>
                            <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                                当日の受付で、このQRコードを見せてください。
                            </p>
                            <WalletButtons groupId={groupId} eventId={eventId} wallets={wallets} />
                        </div>
                    </Card>
                )}
            </div>
        </Page>
    );
}

/** 回答期限を過ぎた後に表示する、変更できない回答 */
function ClosedAnswer({ attendance }: { attendance: AttendancePayload }) {
    return (
        <>
            <p className="mt-4 text-2xl font-bold">{ATTENDANCE_LABELS[attendance.status]}</p>
            {attendance.comment && (
                <p className="mt-2 leading-relaxed whitespace-pre-wrap wrap-anywhere">{attendance.comment}</p>
            )}
            <Message tone="muted" className="mt-3">
                回答期限を過ぎたため、変更できません。変更がある場合は、主催者に連絡してください。
            </Message>
        </>
    );
}
