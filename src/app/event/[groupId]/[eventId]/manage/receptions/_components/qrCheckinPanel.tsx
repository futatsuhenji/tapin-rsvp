// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useCallback, useRef, useState } from 'react';

import QrCodeScanner from '@/components/qrCodeScanner';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { Alert, Message } from '@/components/ui/message';
import { RECEPTION_ATTENDANCE_LABELS } from '@/utils/attendanceLabels';

import { checkinByCode } from '../actions';
import type { Attendee } from '../actions';


export type CheckinAttendee = Attendee;

type ScanResult = {
    key: number;
    kind: 'checked-in' | 'already' | 'error';
    attendee?: CheckinAttendee;
    message?: string;
};

type Properties = {
    groupId: string;
    eventId: string;
    /** 受付した参加者の情報で一覧を更新する */
    onCheckedIn: (attendee: CheckinAttendee) => void;
    /** 会費の全額徴収を行う（確認ダイアログを表示する） */
    onRequestFullPayment: (attendee: CheckinAttendee) => void;
};

/** 同じQRコードを続けて読み取った場合に無視する時間（ミリ秒） */
const DUPLICATE_SCAN_INTERVAL_MS = 3000;

/** 表示する直近の読み取り結果の数 */
const MAX_RESULTS = 5;

const RESULT_TONES = {
    'checked-in': 'success',
    already: 'warn',
    error: 'error',
} as const;


/**
 * 読み取ったQRコードから受付コードを取り出す。
 *
 * 受付用QRコードは受付用のURL（`/event/:groupId/:eventId/manage/receptions/checkin?code=...`）を含む。
 *
 * @returns 受付コード（このイベントの受付用QRコードでなければ null）
 */
function extractReceptionCode(text: string, groupId: string, eventId: string): string | null {
    try {
        const url = new URL(text);
        return url.pathname === `/event/${groupId}/${eventId}/manage/receptions/checkin`
            ? url.searchParams.get('code')
            : null;
    } catch {
        return null;
    }
}


function ScanResultContent({ result, onRequestFullPayment }: {
    result: ScanResult;
    onRequestFullPayment: (attendee: CheckinAttendee) => void;
}) {
    const { attendee } = result;
    if (!attendee) return result.message;
    const fee = attendee.feeAmount === null
        ? ''
        : ` ／ 会費: ${attendee.feePaid.toLocaleString()} / ${attendee.feeAmount.toLocaleString()} 円`;
    const hasUnpaidFee = attendee.feeAmount !== null && attendee.feePaid < attendee.feeAmount;
    return (
        <>
            <p className="text-sm font-semibold text-gray-900">
                {result.kind === 'already' ? '受付済み: ' : '受付しました: '}
                {attendee.name}
            </p>
            <p className="text-xs text-gray-600">事前回答: {RECEPTION_ATTENDANCE_LABELS[attendee.response]}{fee}</p>
            {hasUnpaidFee && (
                <Button variant="accent" size="xs" onClick={() => onRequestFullPayment(attendee)} className="mt-2">
                    会費を全額徴収
                </Button>
            )}
        </>
    );
}


/**
 * カメラで受付用QRコードを読み取り、続けて受付を行うパネル。
 */
export default function QrCheckinPanel({ groupId, eventId, onCheckedIn, onRequestFullPayment }: Properties) {
    const [open, setOpen] = useState(false);
    const [results, setResults] = useState<ScanResult[]>([]);
    const lastScanReference = useRef<{ text: string; at: number } | null>(null);
    const busyReference = useRef(false);
    const keyReference = useRef(0);

    const pushResult = useCallback((result: Omit<ScanResult, 'key'>) => {
        keyReference.current += 1;
        const key = keyReference.current;
        setResults((previous) => [{ key, ...result }, ...previous].slice(0, MAX_RESULTS));
    }, []);

    const handleDetect = useCallback(async (text: string) => {
        const now = Date.now();
        const last = lastScanReference.current;
        const isDuplicate = last !== null && last.text === text && now - last.at < DUPLICATE_SCAN_INTERVAL_MS;
        if (busyReference.current || isDuplicate) return;
        lastScanReference.current = { text, at: now };

        const code = extractReceptionCode(text, groupId, eventId);
        if (!code) {
            pushResult({ kind: 'error', message: 'このイベントの受付用QRコードではありません' });
            return;
        }

        busyReference.current = true;
        try {
            const result = await checkinByCode(groupId, eventId, code);
            if (!result.ok) {
                pushResult({ kind: 'error', message: result.message });
                return;
            }
            onCheckedIn(result.data.attendee);
            pushResult({
                kind: result.data.alreadyCheckedIn ? 'already' : 'checked-in',
                attendee: result.data.attendee,
            });
        } catch (e) {
            console.error(e);
            pushResult({ kind: 'error', message: '通信に失敗しました' });
        } finally {
            busyReference.current = false;
        }
    }, [groupId, eventId, onCheckedIn, pushResult]);

    return (
        <Card as="section" className="mt-6 p-4">
            <CardHeader
                title="QRコードで受付"
                description="参加者がイベントページに表示する受付用QRコードを、カメラで続けて読み取れます。"
            >
                <Button variant={open ? 'secondary' : 'primary'} onClick={() => setOpen((previous) => !previous)}>
                    {open ? 'カメラを停止' : 'カメラで読み取る'}
                </Button>
            </CardHeader>

            {open && (
                <div className="mt-4 grid gap-4 md:grid-cols-2">
                    <QrCodeScanner onDetect={(text) => void handleDetect(text)} />
                    <div className="space-y-2" aria-live="polite">
                        {results.length === 0 && <Message tone="muted">QRコードを枠内に映してください。</Message>}
                        {results.map((result) => (
                            <Alert key={result.key} tone={RESULT_TONES[result.kind]} className="p-3">
                                <ScanResultContent result={result} onRequestFullPayment={onRequestFullPayment} />
                            </Alert>
                        ))}
                    </div>
                </div>
            )}
        </Card>
    );
}
