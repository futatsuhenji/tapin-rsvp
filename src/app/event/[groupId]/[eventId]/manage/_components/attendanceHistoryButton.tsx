// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useState } from 'react';

import { getAttendanceHistory } from '../actions';
import type { AttendanceHistoryItem } from '../actions';
import { Button } from '@/components/ui/button';
import { Message } from '@/components/ui/message';
import { Modal } from '@/components/ui/modal';
import { ATTENDANCE_LABELS } from '@/utils/attendanceLabels';
import { formatDateTime } from '@/utils/dateTime';

import type { FetchState } from '@/utils/uiState';


type Properties = {
    groupId: string;
    eventId: string;
    userId: string;
    userName: string;
};

const SOURCE_LABELS: Record<string, string> = {
    mail: 'メールのボタン',
    web: 'Webページ',
    register: '当日の参加登録',
};

/**
 * 参加者の出欠回答の変更履歴を表示するボタン（クリックでダイアログを開く）。
 */
export default function AttendanceHistoryButton({ groupId, eventId, userId, userName }: Properties) {
    const [open, setOpen] = useState(false);
    const [state, setState] = useState<FetchState>('loading');
    const [histories, setHistories] = useState<AttendanceHistoryItem[]>([]);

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
            <Button variant="ghost" size="xs" aria-label={`${userName} さんの回答履歴`} onClick={() => void show()}>
                履歴
            </Button>
            {open && (
                <Modal
                    title={`${userName} さんの回答履歴`}
                    onDismiss={() => setOpen(false)}
                    footer={<Button variant="secondary" onClick={() => setOpen(false)}>閉じる</Button>}
                >
                    <div className="mt-4 max-h-[60vh] overflow-y-auto">
                        {state === 'loading' && <Message tone="muted">読込中…</Message>}
                        {state === 'error' && <Message tone="error">履歴を取得できませんでした</Message>}
                        {state === 'idle' && histories.length === 0 && (
                            <Message tone="muted">回答の履歴はありません</Message>
                        )}
                        {state === 'idle' && histories.length > 0 && (
                            <ol className="divide-y">
                                {histories.map((history, index) => (
                                    <li
                                        key={`${history.createdAt}-${index}`}
                                        className="py-3"
                                    >
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                            <span className="text-sm font-bold">
                                                {history.attendance ? ATTENDANCE_LABELS[history.attendance] : '—'}
                                            </span>
                                            <span className="text-xs text-muted-foreground">
                                                {formatDateTime(history.createdAt, '-', { second: '2-digit' })}
                                            </span>
                                        </div>
                                        <p className="mt-1 text-xs text-muted-foreground">
                                            回答方法: {SOURCE_LABELS[history.source] ?? history.source}
                                        </p>
                                        {history.comment && (
                                            <Message className="mt-1 whitespace-pre-wrap">{history.comment}</Message>
                                        )}
                                    </li>
                                ))}
                            </ol>
                        )}
                    </div>
                </Modal>
            )}
        </>
    );
}
