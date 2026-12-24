// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { changeSurveyStatus, deleteSurvey } from '../actions';
import { useDialogs } from '@/components/dialogProvider';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Alert } from '@/components/ui/message';

import type { SurveyStatus } from '@/utils/surveyStatus';

const OPERATIONS = {
    draft: {
        operation: 'publish',
        label: '公開する',
        description: '参加者にはまだ見えません。公開すると、イベントページから回答できるようになります。',
        confirmation: 'アンケートを公開しますか？',
    },
    open: {
        operation: 'close',
        label: '受付を終了',
        description: '回答を受け付けています。参加者は、イベントページから回答できます。',
        confirmation: '受付を終了しますか？',
    },
    closed: {
        operation: 'reopen',
        label: '受付を再開',
        description: '受付を終了しています。',
        confirmation: '受付を再開しますか？',
    },
} as const;

/** アンケートの公開・受付終了・再開・削除 */
export default function SurveyOperations({ groupId, eventId, surveyId, status, responseCount }: {
    groupId: string;
    eventId: string;
    surveyId: string;
    status: SurveyStatus;
    responseCount: number;
}) {
    const router = useRouter();
    const { confirm } = useDialogs();
    const [isPending, setIsPending] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const { operation, label, description, confirmation } = OPERATIONS[status];

    const handleChange = async () => {
        const confirmed = await confirm({
            title: confirmation,
            confirmLabel: label,
        });
        if (!confirmed) return;
        setIsPending(true);
        setError(null);
        try {
            const result = await changeSurveyStatus(groupId, eventId, surveyId, operation);
            if (!result.ok) setError(result.message);
        } catch (e) {
            console.error(e);
            setError('変更に失敗しました');
        }
        setIsPending(false);
    };

    const handleDelete = async () => {
        const target = responseCount > 0 ? `アンケートと、届いた${responseCount}件の回答` : 'アンケート';
        const confirmed = await confirm({
            title: `${target}を削除しますか？`,
            message: '元に戻すことはできません。',
            confirmLabel: '削除',
            isDanger: true,
        });
        if (!confirmed) return;
        setIsPending(true);
        setError(null);
        try {
            const result = await deleteSurvey(groupId, eventId, surveyId);
            if (result.ok) {
                router.push(`/event/${groupId}/${eventId}/manage/surveys`);
                return;
            }
            setError(result.message);
        } catch (e) {
            console.error(e);
            setError('削除に失敗しました');
        }
        setIsPending(false);
    };

    return (
        <Card as="section" aria-label="受付の操作">
            <p className="text-sm leading-relaxed">{description}</p>
            {error && <Alert tone="error" className="mt-4">{error}</Alert>}
            <div className="mt-4 flex flex-wrap justify-between gap-3">
                <Button
                    variant={status === 'draft' ? 'primary' : 'secondary'}
                    onClick={() => void handleChange()}
                    disabled={isPending}
                >
                    {label}
                </Button>
                <Button variant="danger" onClick={() => void handleDelete()} disabled={isPending}>削除</Button>
            </div>
        </Card>
    );
}
