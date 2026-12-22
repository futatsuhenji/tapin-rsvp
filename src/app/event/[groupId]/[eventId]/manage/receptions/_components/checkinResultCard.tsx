// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useState } from 'react';

import { updateReception } from '../actions';
import { Button } from '@/components/ui/button';
import { Card, Fact, Facts } from '@/components/ui/card';
import { Alert, Message } from '@/components/ui/message';
import { RECEPTION_ATTENDANCE_LABELS } from '@/utils/attendanceLabels';
import { formatDateTime } from '@/utils/dateTime';

import type { CheckinResult } from '../actions';

/** 受付した参加者の情報と、会費の徴収 */
export default function CheckinResultCard({ groupId, eventId, result: { alreadyCheckedIn, attendee: initialAttendee } }: {
    groupId: string;
    eventId: string;
    result: CheckinResult;
}) {
    const [attendee, setAttendee] = useState(initialAttendee);
    const [isCollecting, setIsCollecting] = useState(false);
    const [feeMessage, setFeeMessage] = useState('');

    const collectFee = async () => {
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
            setAttendee(response.data);
            setFeeMessage('会費を徴収済みにしました');
        } catch (e) {
            console.error(e);
            setFeeMessage('会費の更新に失敗しました');
        } finally {
            setIsCollecting(false);
        }
    };

    return (
        <Card>
            <Alert tone={alreadyCheckedIn ? 'warn' : 'success'} className="text-base font-bold">
                {alreadyCheckedIn
                    ? `既に受付済みです（${formatDateTime(attendee.receptionUpdatedAt, '-', { year: undefined })}）`
                    : '受付しました'}
            </Alert>
            <p className="mt-5 text-3xl font-bold wrap-anywhere">{attendee.name}</p>
            <p className="mt-1 text-sm text-muted-foreground wrap-anywhere">{attendee.email}</p>
            <Facts className="mt-5 grid-cols-2">
                <Fact label="事前回答" value={RECEPTION_ATTENDANCE_LABELS[attendee.response]} />
                <Fact
                    label="会費（徴収済み / 設定額）"
                    value={attendee.feeAmount === null
                        ? '未設定'
                        : [
                            `${attendee.feePaid.toLocaleString()} /`,
                            `${attendee.feeAmount.toLocaleString()} 円`,
                        ].join(' ')}
                />
            </Facts>
            {attendee.comment && (
                <Facts className="mt-4">
                    <Fact
                        label="コメント"
                        value={attendee.comment}
                        className="font-normal whitespace-pre-wrap"
                    />
                </Facts>
            )}
            {attendee.feeAmount !== null && attendee.feePaid < attendee.feeAmount && (
                <Button
                    size="lg"
                    onClick={() => void collectFee()}
                    disabled={isCollecting}
                    className="mt-6 w-full"
                >
                    {isCollecting
                        ? '更新中…'
                        : `会費の残り ${(attendee.feeAmount - attendee.feePaid).toLocaleString()} 円を徴収済みにする`}
                </Button>
            )}
            {feeMessage && <Message className="mt-3">{feeMessage}</Message>}
        </Card>
    );
}
