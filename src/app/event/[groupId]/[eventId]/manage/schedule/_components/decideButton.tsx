// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useState } from 'react';

import { decideSchedule } from '../actions';
import { Button } from '@/components/ui/button';
import { Fact, Facts } from '@/components/ui/card';
import { Alert } from '@/components/ui/message';
import { Modal } from '@/components/ui/modal';

import type { DecisionWarning } from '@/utils/schedule';

const WARNING_MESSAGES: Record<DecisionWarning, string> = {
    overwrite: 'イベントには、すでに日時が設定されています。この候補日の日時で上書きします。',
    invited: '招待メールを送信済みの参加者がいます。日時の変更は自動では伝わらないため、必要に応じてお知らせを送ってください。',
    deadline: '出欠の回答期限が、この候補日の開始日時より後になっています。確定した後に、「イベント情報」で回答期限を見直してください。',
    past: 'この候補日の開始日時は、すでに過ぎています。',
};

/** 日程を確定するボタンと、確認のダイアログ */
export default function DecideButton({
    groupId,
    eventId,
    surveyId,
    candidateId,
    period,
    currentPeriod,
    warnings,
    isChange,
}: {
    groupId: string;
    eventId: string;
    surveyId: string;
    candidateId: string;
    /** 候補日の表記 */
    period: string;
    /** 現在のイベントの日時の表記 */
    currentPeriod: string;
    /** 確定する前に確認が必要な事項 */
    warnings: DecisionWarning[];
    /** すでに確定した日程を変更するか */
    isChange: boolean;
}) {
    const [isOpen, setIsOpen] = useState(false);
    const [isPending, setIsPending] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const label = isChange ? 'この日程に変更' : 'この日程に確定';

    const close = () => {
        if (isPending) return;
        setIsOpen(false);
        setError(null);
    };

    const handleDecide = async () => {
        setIsPending(true);
        setError(null);
        try {
            const result = await decideSchedule(groupId, eventId, surveyId, { candidateId, confirmed: warnings });
            if (result.ok) setIsOpen(false);
            else setError(result.message);
        } catch (e) {
            console.error(e);
            setError('日程を確定できませんでした');
        }
        setIsPending(false);
    };

    return (
        <>
            <Button
                variant="secondary"
                size="sm"
                className="self-start"
                aria-label={`${period}: ${label}`}
                onClick={() => setIsOpen(true)}
            >
                {label}
            </Button>
            {isOpen && (
                <Modal
                    title={isChange ? '確定した日程の変更' : '日程の確定'}
                    onDismiss={close}
                    footer={(
                        <>
                            <Button variant="secondary" onClick={close} disabled={isPending}>キャンセル</Button>
                            <Button onClick={() => void handleDecide()} disabled={isPending}>
                                {isPending ? '確定中…' : label}
                            </Button>
                        </>
                    )}
                >
                    <Facts className="mt-4">
                        <Fact label="確定する日程" value={period} />
                        <Fact label="現在のイベントの日時" value={currentPeriod} className="font-normal" />
                    </Facts>
                    {warnings.length > 0 && (
                        <Alert tone="warn" className="mt-4">
                            <ul className="list-disc space-y-1 pl-4">
                                {warnings.map((warning) => <li key={warning}>{WARNING_MESSAGES[warning]}</li>)}
                            </ul>
                        </Alert>
                    )}
                    <p className="mt-4 text-sm leading-relaxed">
                        イベントの日時に反映し、回答の受付を終了します。参加者へのメールは自動では送信しません。
                    </p>
                    {error && <Alert tone="error" className="mt-4">{error}</Alert>}
                </Modal>
            )}
        </>
    );
}
