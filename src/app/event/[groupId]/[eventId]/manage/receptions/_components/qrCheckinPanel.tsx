// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useCallback, useRef, useState } from 'react';

import QrCodeScanner from '@/components/qrCodeScanner';


import { checkinByCode } from '../actions';
import type { AttendanceStatus, Attendee } from '../actions';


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

const RESPONSE_LABELS: Record<AttendanceStatus, string> = {
    PRESENCE: '出席',
    PRESENCE_PARTIALLY: '遅刻・早退',
    ABSENCE: '欠席',
    UNANSWERED: '参加申込者',
};

const RESULT_STYLES: Record<ScanResult['kind'], string> = {
    'checked-in': 'border-emerald-200 bg-emerald-50',
    already: 'border-amber-200 bg-amber-50',
    error: 'border-red-200 bg-red-50',
};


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
    if (!attendee) return <p className="text-sm text-red-800">{result.message}</p>;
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
            <p className="text-xs text-gray-600">事前回答: {RESPONSE_LABELS[attendee.response]}{fee}</p>
            {hasUnpaidFee && (
                <button
                    type="button"
                    onClick={() => onRequestFullPayment(attendee)}
                    className={[
                        'mt-2 rounded-md bg-indigo-600 px-3 py-1',
                        'text-xs font-semibold text-white hover:bg-indigo-700',
                    ].join(' ')}
                >
                    会費を全額徴収
                </button>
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
        <section className="mt-6 rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                    <h2 className="text-base font-semibold text-gray-900">QRコードで受付</h2>
                    <p className="text-sm text-gray-600">
                        参加者がイベントページに表示する受付用QRコードを、カメラで続けて読み取れます。
                    </p>
                </div>
                <button
                    type="button"
                    onClick={() => setOpen((previous) => !previous)}
                    className={[
                        'rounded-md px-4 py-2 text-sm font-semibold shadow-sm transition',
                        open
                            ? 'border border-gray-200 bg-white text-gray-800 hover:border-gray-300'
                            : 'bg-blue-600 text-white hover:bg-blue-700',
                    ].join(' ')}
                >
                    {open ? 'カメラを停止' : 'カメラで読み取る'}
                </button>
            </div>

            {open && (
                <div className="mt-4 grid gap-4 md:grid-cols-2">
                    <QrCodeScanner onDetect={(text) => void handleDetect(text)} />
                    <div className="space-y-2" aria-live="polite">
                        {results.length === 0 && (
                            <p className="text-sm text-gray-500">QRコードを枠内に映してください。</p>
                        )}
                        {results.map((result) => (
                            <div key={result.key} className={`rounded-md border p-3 ${RESULT_STYLES[result.kind]}`}>
                                <ScanResultContent result={result} onRequestFullPayment={onRequestFullPayment} />
                            </div>
                        ))}
                    </div>
                </div>
            )}
        </section>
    );
}
