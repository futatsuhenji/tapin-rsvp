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
 * 参加者の出欠回答の変更履歴を表示するボタン（履歴を取得してからダイアログを開く）。
 */
export default function AttendanceHistoryButton({ groupId, eventId, userId, userName }: Properties) {
    const [isFetching, setIsFetching] = useState(false);
    // 表示中の履歴（取得に失敗した場合は 'error'、ダイアログを閉じている場合は null）
    const [histories, setHistories] = useState<AttendanceHistoryItem[] | 'error' | null>(null);

    const show = async () => {
        setIsFetching(true);
        try {
            setHistories(await getAttendanceHistory(groupId, eventId, userId));
        } catch (e) {
            console.error(e);
            setHistories('error');
        } finally {
            setIsFetching(false);
        }
    };

    return (
        <>
            <Button
                variant="ghost"
                size="xs"
                aria-label={`${userName} さんの回答履歴`}
                aria-busy={isFetching}
                disabled={isFetching}
                onClick={() => void show()}
            >
                履歴
            </Button>
            {histories && (
                <Modal
                    title={`${userName} さんの回答履歴`}
                    onDismiss={() => setHistories(null)}
                    footer={<Button variant="secondary" onClick={() => setHistories(null)}>閉じる</Button>}
                >
                    <div className="mt-4 max-h-[60vh] overflow-y-auto">
                        {histories === 'error' && <Message tone="error">履歴を取得できませんでした</Message>}
                        {histories !== 'error' && histories.length === 0 && (
                            <Message tone="muted">回答の履歴はありません</Message>
                        )}
                        {histories !== 'error' && histories.length > 0 && (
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
