// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';


import { checkinByCode, updateReception } from '../actions';
import type { AttendanceStatus, Attendee } from '../actions';


type CheckinAttendee = Attendee;

type CheckinResult =
    | { state: 'loading' }
    | { state: 'error'; message: string }
    | { state: 'done'; alreadyCheckedIn: boolean; attendee: CheckinAttendee };

const RESPONSE_LABELS: Record<AttendanceStatus, string> = {
    PRESENCE: '出席',
    PRESENCE_PARTIALLY: '遅刻・早退',
    ABSENCE: '欠席',
    UNANSWERED: '参加申込者',
};

const CHECKED_IN_CLASS = 'text-sm font-semibold text-emerald-800';
const ALREADY_CHECKED_IN_CLASS = 'text-sm font-semibold text-amber-800';

function formatDateTime(value: string | null | undefined): string {
    if (!value) return '-';
    return new Intl.DateTimeFormat('ja-JP', {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
    }).format(new Date(value));
}

export default function ReceptionCheckinPage() {
    const { groupId, eventId } = useParams<{ groupId: string; eventId: string }>();
    const code = useSearchParams().get('code');
    const [result, setResult] = useState<CheckinResult>({ state: 'loading' });
    const [isCollecting, setIsCollecting] = useState(false);
    const [feeMessage, setFeeMessage] = useState('');

    useEffect(() => {
        const checkin = async () => {
            if (!groupId || !eventId) return;
            if (!code) {
                setResult({ state: 'error', message: '受付用QRコードの情報がありません' });
                return;
            }
            try {
                const response = await checkinByCode(groupId, eventId, code);
                if (!response.ok) {
                    setResult({ state: 'error', message: response.message });
                    return;
                }
                setResult({ state: 'done', ...response.data });
            } catch (e) {
                console.error(e);
                setResult({ state: 'error', message: '通信に失敗しました' });
            }
        };
        void checkin();
    }, [groupId, eventId, code]);

    const collectFee = async (attendee: CheckinAttendee) => {
        if (attendee.feeAmount === null) return;
        setIsCollecting(true);
        setFeeMessage('');
        try {
            const response = await updateReception(groupId, eventId, {
                userId: attendee.id,
                receipted: attendee.feeAmount,
                amount: attendee.feeAmount,
            });
            if (!response.ok) {
                setFeeMessage(response.message);
                return;
            }
            setResult((previous) => (previous.state === 'done' ? { ...previous, attendee: response.data } : previous));
            setFeeMessage('会費を徴収済みにしました');
        } catch (e) {
            console.error(e);
            setFeeMessage('会費の更新に失敗しました');
        } finally {
            setIsCollecting(false);
        }
    };

    return (
        <div className="mx-auto max-w-xl px-4 py-10">
            <header className="mb-6">
                <p className="text-sm text-gray-500">QRコードで受付</p>
                <h1 className="text-2xl font-semibold text-gray-900">受付</h1>
            </header>

            {result.state === 'loading' && (
                <div className="rounded-lg border border-gray-200 bg-white p-6 text-gray-600 shadow-sm">受付しています…</div>
            )}

            {result.state === 'error' && (
                <div className="rounded-lg border border-red-200 bg-red-50 p-6 text-red-800 shadow-sm">
                    {result.message}
                </div>
            )}

            {result.state === 'done' && (
                <section
                    className={`rounded-lg border p-6 shadow-sm ${
                        result.alreadyCheckedIn ? 'border-amber-200 bg-amber-50' : 'border-emerald-200 bg-emerald-50'
                    }`}
                >
                    <p className={result.alreadyCheckedIn ? ALREADY_CHECKED_IN_CLASS : CHECKED_IN_CLASS}>
                        {result.alreadyCheckedIn
                            ? `既に受付済みです（${formatDateTime(result.attendee.receptionUpdatedAt)}）`
                            : '受付しました'}
                    </p>
                    <p className="mt-2 text-2xl font-semibold text-gray-900">{result.attendee.name}</p>
                    <p className="text-sm text-gray-600">{result.attendee.email}</p>
                    <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
                        <div>
                            <dt className="text-gray-500">事前回答</dt>
                            <dd className="font-medium text-gray-900">{RESPONSE_LABELS[result.attendee.response]}</dd>
                        </div>
                        <div>
                            <dt className="text-gray-500">会費</dt>
                            <dd className="font-medium text-gray-900">
                                {result.attendee.feeAmount === null
                                    ? '未設定'
                                    : [
                                        `${result.attendee.feePaid.toLocaleString()} /`,
                                        `${result.attendee.feeAmount.toLocaleString()} 円`,
                                    ].join(' ')}
                            </dd>
                        </div>
                    </dl>
                    {result.attendee.comment && (
                        <p className="mt-3 whitespace-pre-wrap text-sm text-gray-700">
                            コメント: {result.attendee.comment}
                        </p>
                    )}
                    {result.attendee.feeAmount !== null && result.attendee.feePaid < result.attendee.feeAmount && (
                        <button
                            type="button"
                            onClick={() => void collectFee(result.attendee)}
                            disabled={isCollecting}
                            className={[
                                'mt-4 inline-flex items-center justify-center rounded-md bg-indigo-600 px-4 py-2',
                                'text-sm font-semibold text-white shadow-sm hover:bg-indigo-700',
                                'disabled:cursor-not-allowed disabled:opacity-60',
                            ].join(' ')}
                        >
                            {isCollecting ? '更新中…' : '会費を全額徴収済みにする'}
                        </button>
                    )}
                    {feeMessage && <p className="mt-2 text-sm text-gray-700">{feeMessage}</p>}
                </section>
            )}

            <p className="mt-6 text-sm text-gray-600">続けて受付する場合は、次の参加者のQRコードを読み取ってください。</p>
            <Link
                href={`/event/${groupId}/${eventId}/manage/receptions`}
                className={[
                    'mt-3 inline-flex rounded-md border border-gray-200 bg-white px-3 py-2',
                    'text-sm font-medium text-gray-700 shadow-sm hover:border-gray-300',
                ].join(' ')}
            >
                当日出欠管理へ
            </Link>
        </div>
    );
}
