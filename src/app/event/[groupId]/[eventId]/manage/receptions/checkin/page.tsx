// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useEffect, useState } from 'react';
import { useParams, useSearchParams } from 'next/navigation';

import { checkinByCode, updateReception } from '../actions';
import type { Attendee } from '../actions';
import { Page, PageHeader } from '@/components/page';
import { Button, ButtonLink } from '@/components/ui/button';
import { Card, Fact, Facts } from '@/components/ui/card';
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
        <Page width="xl" className="space-y-6">
            <PageHeader title="QRコードで受付" />

            <div role="status">
                {result.state === 'loading' && <Card className="text-muted-foreground">受付しています…</Card>}

                {result.state === 'error' && (
                    <Alert tone="error" className="p-6 text-base">
                        <p className="font-bold">受付できませんでした</p>
                        <p>{result.message}</p>
                    </Alert>
                )}

                {result.state === 'done' && (
                    <Card>
                        <Alert tone={result.alreadyCheckedIn ? 'warn' : 'success'} className="text-base font-bold">
                            {result.alreadyCheckedIn
                                ? `既に受付済みです（${formatDateTime(result.attendee.receptionUpdatedAt, '-', { year: undefined })}）`
                                : '受付しました'}
                        </Alert>
                        <p className="mt-5 text-3xl font-bold wrap-anywhere">{result.attendee.name}</p>
                        <p className="mt-1 text-sm text-muted-foreground wrap-anywhere">{result.attendee.email}</p>
                        <Facts className="mt-5 grid-cols-2">
                            <Fact label="事前回答" value={RECEPTION_ATTENDANCE_LABELS[result.attendee.response]} />
                            <Fact
                                label="会費（徴収済み / 設定額）"
                                value={result.attendee.feeAmount === null
                                    ? '未設定'
                                    : [
                                        `${result.attendee.feePaid.toLocaleString()} /`,
                                        `${result.attendee.feeAmount.toLocaleString()} 円`,
                                    ].join(' ')}
                            />
                        </Facts>
                        {result.attendee.comment && (
                            <Facts className="mt-4">
                                <Fact
                                    label="コメント"
                                    value={result.attendee.comment}
                                    className="font-normal whitespace-pre-wrap"
                                />
                            </Facts>
                        )}
                        {result.attendee.feeAmount !== null && result.attendee.feePaid < result.attendee.feeAmount && (
                            <Button
                                size="lg"
                                onClick={() => void collectFee(result.attendee)}
                                disabled={isCollecting}
                                className="mt-6 w-full"
                            >
                                {isCollecting
                                    ? '更新中…'
                                    : `会費の残り ${(result.attendee.feeAmount - result.attendee.feePaid).toLocaleString()} 円を徴収済みにする`}
                            </Button>
                        )}
                        {feeMessage && <Message className="mt-3">{feeMessage}</Message>}
                    </Card>
                )}
            </div>

            <div>
                <p className="text-sm text-muted-foreground">
                    続けて受付する場合は、次の参加者のQRコードを読み取ってください。
                </p>
                <ButtonLink href={`/event/${groupId}/${eventId}/manage/receptions`} size="sm" className="mt-3">
                    受付の一覧へ
                </ButtonLink>
            </div>
        </Page>
    );
}
