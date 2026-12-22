// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useEffect, useState } from 'react';
import { useParams, useSearchParams } from 'next/navigation';

import { checkinByCode, updateReception } from '../actions';
import type { Attendee } from '../actions';
import { PageContainer, PageHeader } from '@/components/page';
import { Button, ButtonLink } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Alert, Message } from '@/components/ui/message';
import { RECEPTION_ATTENDANCE_LABELS } from '@/utils/attendanceLabels';
import { formatDateTime } from '@/utils/dateTime';


type CheckinAttendee = Attendee;

type CheckinResult =
    | { state: 'loading' }
    | { state: 'error'; message: string }
    | { state: 'done'; alreadyCheckedIn: boolean; attendee: CheckinAttendee };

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
        <PageContainer width="xl">
            <PageHeader className="mb-6" label="QRコードで受付" title="受付" />

            {result.state === 'loading' && (
                <Card className="text-gray-600">受付しています…</Card>
            )}

            {result.state === 'error' && (
                <Alert tone="error" className="p-6 text-base">{result.message}</Alert>
            )}

            {result.state === 'done' && (
                <Alert tone={result.alreadyCheckedIn ? 'warn' : 'success'} className="p-6">
                    <p className="font-semibold">
                        {result.alreadyCheckedIn
                            ? `既に受付済みです（${formatDateTime(result.attendee.receptionUpdatedAt, '-', { year: undefined })}）`
                            : '受付しました'}
                    </p>
                    <p className="mt-2 text-2xl font-semibold text-gray-900">{result.attendee.name}</p>
                    <p className="text-sm text-gray-600">{result.attendee.email}</p>
                    <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
                        <div>
                            <dt className="text-gray-500">事前回答</dt>
                            <dd className="font-medium text-gray-900">{RECEPTION_ATTENDANCE_LABELS[result.attendee.response]}</dd>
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
                        <Message className="mt-3 whitespace-pre-wrap">コメント: {result.attendee.comment}</Message>
                    )}
                    {result.attendee.feeAmount !== null && result.attendee.feePaid < result.attendee.feeAmount && (
                        <Button
                            variant="accent"
                            onClick={() => void collectFee(result.attendee)}
                            disabled={isCollecting}
                            className="mt-4"
                        >
                            {isCollecting ? '更新中…' : '会費を全額徴収済みにする'}
                        </Button>
                    )}
                    {feeMessage && <Message className="mt-2">{feeMessage}</Message>}
                </Alert>
            )}

            <p className="mt-6 text-sm text-gray-600">続けて受付する場合は、次の参加者のQRコードを読み取ってください。</p>
            <ButtonLink href={`/event/${groupId}/${eventId}/manage/receptions`} size="sm" className="mt-3">
                当日出欠管理へ
            </ButtonLink>
        </PageContainer>
    );
}
