// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useState } from 'react';


import { getAttendanceHistory } from '../actions';
import type { AttendanceHistoryItem, AttendanceStatus } from '../actions';


type HistoryItem = AttendanceHistoryItem;

type Properties = {
    groupId: string;
    eventId: string;
    userId: string;
    userName: string;
};

const STATUS_LABELS: Record<AttendanceStatus, string> = {
    PRESENCE: '出席',
    PRESENCE_PARTIALLY: '遅刻・早退',
    ABSENCE: '欠席',
    UNANSWERED: '未回答',
};

const SOURCE_LABELS: Record<string, string> = {
    mail: 'メールのボタン',
    web: 'Webページ',
    register: '当日の参加登録',
};

function formatDateTime(value: string): string {
    return new Intl.DateTimeFormat('ja-JP', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
    }).format(new Date(value));
}

/**
 * 参加者の出欠回答の変更履歴を表示するボタン（クリックでダイアログを開く）。
 */
export default function AttendanceHistoryButton({ groupId, eventId, userId, userName }: Properties) {
    const [open, setOpen] = useState(false);
    const [state, setState] = useState<'loading' | 'idle' | 'error'>('loading');
    const [histories, setHistories] = useState<HistoryItem[]>([]);

    const show = async () => {
        setOpen(true);
        setState('loading');
        try {
            setHistories(await getAttendanceHistory(groupId, eventId, userId));
            setState('idle');
        } catch (e) {
            console.error(e);
            setState('error');
        }
    };

    return (
        <>
            <button
                type="button"
                onClick={() => void show()}
                className={[
                    'inline-flex items-center rounded-md border border-gray-200 px-3 py-1',
                    'text-xs font-semibold text-gray-700 hover:bg-gray-50',
                ].join(' ')}
            >
                履歴
            </button>
            {open && (
                <div
                    className="fixed inset-0 z-30 flex items-center justify-center bg-black/40 px-4"
                    role="dialog"
                    aria-modal="true"
                >
                    <div className="w-full max-w-lg rounded-lg bg-white p-6 shadow-xl">
                        <h3 className="text-lg font-semibold text-gray-900">{userName} さんの回答履歴</h3>
                        <div className="mt-4 max-h-[60vh] overflow-y-auto">
                            {state === 'loading' && <p className="text-sm text-gray-500">読込中…</p>}
                            {state === 'error' && <p className="text-sm text-red-600">履歴を取得できませんでした</p>}
                            {state === 'idle' && histories.length === 0 && (
                                <p className="text-sm text-gray-500">回答の履歴はありません</p>
                            )}
                            {state === 'idle' && histories.length > 0 && (
                                <ol className="space-y-3">
                                    {histories.map((history, index) => (
                                        <li
                                            key={`${history.createdAt}-${index}`}
                                            className="rounded-md border border-gray-200 p-3"
                                        >
                                            <div className="flex flex-wrap items-center justify-between gap-2">
                                                <span className="text-sm font-semibold text-gray-900">
                                                    {history.attendance ? STATUS_LABELS[history.attendance] : '—'}
                                                </span>
                                                <span className="text-xs text-gray-500">
                                                    {formatDateTime(history.createdAt)}
                                                </span>
                                            </div>
                                            <p className="mt-1 text-xs text-gray-500">
                                                回答方法: {SOURCE_LABELS[history.source] ?? history.source}
                                            </p>
                                            {history.comment && (
                                                <p className="mt-1 whitespace-pre-wrap text-sm text-gray-700">
                                                    {history.comment}
                                                </p>
                                            )}
                                        </li>
                                    ))}
                                </ol>
                            )}
                        </div>
                        <div className="mt-6 flex justify-end">
                            <button
                                type="button"
                                onClick={() => setOpen(false)}
                                className={[
                                    'rounded-md border border-gray-200 bg-white px-4 py-2',
                                    'text-sm font-semibold text-gray-800 shadow-sm hover:border-gray-300',
                                ].join(' ')}
                            >
                                閉じる
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </>
    );
}
