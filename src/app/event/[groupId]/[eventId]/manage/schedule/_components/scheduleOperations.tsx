// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useState } from 'react';

import { cancelScheduleDecision, changeScheduleStatus, deleteSchedule } from '../actions';
import { useDialogs } from '@/components/dialogProvider';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Alert, Message } from '@/components/ui/message';

import type { ActionResult } from '@/utils/action';
import type { ScheduleStatus } from '@/utils/schedule';

const OPERATIONS = {
    draft: {
        operation: 'publish',
        label: '公開する',
        description: '参加者にはまだ見えません。公開すると、イベントページから回答できるようになります。案内メールは、公開した後に送れます。',
        confirmation: '日程調整を公開しますか？',
    },
    open: {
        operation: 'close',
        label: '受付を終了',
        description: '回答を受け付けています。日程を確定すると、受付も終了します。',
        confirmation: '受付を終了しますか？',
        effect: '参加者は、回答の送信や修正ができなくなります。',
    },
    closed: {
        operation: 'reopen',
        label: '受付を再開',
        description: '受付を終了しています。参加者は、自分の回答を確認できますが、変更はできません。',
        confirmation: '受付を再開しますか？',
    },
    decided: {
        operation: 'cancel',
        label: '確定を取り消す',
        description: '日程が確定しています。別の候補日に変えるときは、下の「候補日」から選んでください。受付を再開するときは、先に確定を取り消してください。',
        confirmation: '日程の確定を取り消しますか？',
    },
} as const;

/** 日程調整の公開・受付終了・再開・確定の取り消し・削除 */
export default function ScheduleOperations({ groupId, eventId, surveyId, status, responseCount, restoredPeriod }: {
    groupId: string;
    eventId: string;
    surveyId: string;
    status: ScheduleStatus;
    responseCount: number;
    /** 確定を取り消したときに戻る、イベントの日時の表記（イベントの日時を変更しない場合は null） */
    restoredPeriod: string | null;
}) {
    const { confirm } = useDialogs();
    const [isPending, setIsPending] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const { operation, label, description, confirmation } = OPERATIONS[status];

    const run = async (options: Parameters<typeof confirm>[0], action: () => Promise<ActionResult>) => {
        if (!await confirm(options)) return;
        setIsPending(true);
        setError(null);
        try {
            const result = await action();
            if (!result.ok) setError(result.message);
        } catch (e) {
            console.error(e);
            setError('変更に失敗しました');
        }
        setIsPending(false);
    };

    const handleChange = () => {
        if (operation !== 'cancel') {
            const message = operation === 'close' ? OPERATIONS.open.effect : undefined;
            return run({ title: confirmation, message, confirmLabel: label }, () => changeScheduleStatus(groupId, eventId, surveyId, operation));
        }
        const effect = restoredPeriod
            ? `イベントの日時は、確定する前（${restoredPeriod}）に戻ります。`
            : 'イベントの日時は変わりません。';
        return run({ title: confirmation, message: effect, confirmLabel: label }, () => cancelScheduleDecision(groupId, eventId, surveyId));
    };

    const handleDelete = () => {
        const target = responseCount > 0 ? `日程調整と、届いた${responseCount}名の回答` : '日程調整';
        const effect = status === 'decided' ? 'イベントの日時は変わりません。' : '';
        return run(
            {
                title: `${target}を削除しますか？`,
                message: `元に戻すことはできません。${effect}`,
                confirmLabel: '削除',
                isDanger: true,
            },
            () => deleteSchedule(groupId, eventId, surveyId),
        );
    };

    return (
        <Card as="section" aria-label="受付の操作">
            <p className="text-sm leading-relaxed">{description}</p>
            {error && <Alert tone="error" className="mt-4">{error}</Alert>}
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                <Button
                    variant={status === 'draft' ? 'primary' : 'secondary'}
                    onClick={() => void handleChange()}
                    disabled={isPending}
                >
                    {label}
                </Button>
                <Button variant="danger" onClick={() => void handleDelete()} disabled={isPending}>削除</Button>
            </div>
            <Message tone="muted" className="mt-4">
                日程調整は、1つのイベントに1つだけ作成できます。作り直すときは、削除してから作成してください。
            </Message>
        </Card>
    );
}
