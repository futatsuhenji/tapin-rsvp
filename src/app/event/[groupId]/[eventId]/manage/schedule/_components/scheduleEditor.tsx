// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { saveSchedule } from '../actions';
import { useDialogs } from '@/components/dialogProvider';
import { Button, ButtonLink } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { Field, Input, Textarea } from '@/components/ui/form';
import { Alert, Message } from '@/components/ui/message';
import { parseDateTimeInputValue, toDateTimeInputValue } from '@/utils/dateTime';
import { MAX_CANDIDATES } from '@/utils/scheduleLabels';

import type { ScheduleCandidate } from '@/utils/schedule';
import type { FormEvent } from 'react';

/** 編集中の候補日 */
type CandidateDraft = {
    /** 画面内で候補日を区別するための番号 */
    key: number;
    /** 保存済みの候補日のID（追加した候補日の場合は null） */
    id: string | null;
    startsAt: string; // datetime-local string
    endsAt: string; // datetime-local string
    /** この候補日に回答した人数 */
    answerCount: number;
};

const DAY_MS = 1000 * 60 * 60 * 24;

/** 入力欄の日時を翌日の同じ時刻にする */
function toNextDay(value: string): string {
    const date = parseDateTimeInputValue(value);
    return toDateTimeInputValue(date && new Date(date.getTime() + DAY_MS).toISOString());
}

/** 日程調整の作成・編集フォーム */
export default function ScheduleEditor({ groupId, eventId, schedule }: {
    groupId: string;
    eventId: string;
    /** 編集する日程調整（新しく作成する場合は null） */
    schedule: {
        id: string;
        description: string;
        closesAt: string | null;
        revision: number;
        candidates: Array<ScheduleCandidate & { answerCount: number }>;
    } | null;
}) {
    const { confirm } = useDialogs();
    const router = useRouter();
    const [description, setDescription] = useState(schedule?.description ?? '');
    const [closesAt, setClosesAt] = useState(toDateTimeInputValue(schedule?.closesAt ?? null));
    const [candidates, setCandidates] = useState<CandidateDraft[]>(() => (
        schedule?.candidates.map((candidate, index) => ({
            key: index,
            id: candidate.id,
            startsAt: toDateTimeInputValue(candidate.startsAt),
            endsAt: toDateTimeInputValue(candidate.endsAt),
            answerCount: candidate.answerCount,
        })) ?? [{ key: 0, id: null, startsAt: '', endsAt: '', answerCount: 0 }]
    ));
    // 回答が届いていることを確認したうえで削除した候補日
    const [confirmedRemovals, setConfirmedRemovals] = useState<string[]>([]);
    const [isSaving, setIsSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const managePath = `/event/${groupId}/${eventId}/manage/schedule`;
    const hasResponses = schedule?.candidates.some(({ answerCount }) => answerCount > 0) ?? false;

    const addCandidate = () => {
        setCandidates((previous) => {
            const last = previous.at(-1);
            return [...previous, {
                key: Math.max(-1, ...previous.map(({ key }) => key)) + 1,
                id: null,
                startsAt: toNextDay(last?.startsAt ?? ''),
                endsAt: toNextDay(last?.endsAt ?? ''),
                answerCount: 0,
            }];
        });
    };

    const updateCandidate = (key: number, change: Partial<CandidateDraft>) => {
        setCandidates((previous) => previous.map((item) => (item.key === key ? { ...item, ...change } : item)));
    };

    const removeCandidate = async ({ key, id, answerCount }: CandidateDraft) => {
        if (id && answerCount > 0) {
            const confirmed = await confirm({
                title: 'この候補日を削除しますか？',
                message: `${answerCount}名が回答しています。削除すると、この候補日への回答は見られなくなります。ほかの候補日への回答は残ります。`,
                confirmLabel: '削除',
                isDanger: true,
            });
            if (!confirmed) return;
            setConfirmedRemovals((previous) => [...previous, id]);
        }
        setCandidates((previous) => previous.filter((item) => item.key !== key));
    };

    const handleSave = async (event: FormEvent) => {
        event.preventDefault();
        const periods = candidates.map(({ id, startsAt, endsAt }) => ({
            id,
            startsAt: parseDateTimeInputValue(startsAt)?.toISOString() ?? '',
            endsAt: parseDateTimeInputValue(endsAt)?.toISOString() ?? null,
        }));
        const emptyIndex = periods.findIndex(({ startsAt }) => !startsAt);
        if (emptyIndex !== -1) {
            setError(`候補日${emptyIndex + 1}の開始日時を入力してください`);
            return;
        }
        setIsSaving(true);
        setError(null);
        try {
            const result = await saveSchedule(groupId, eventId, schedule?.id ?? null, {
                description,
                closesAt: parseDateTimeInputValue(closesAt)?.toISOString() ?? null,
                revision: schedule?.revision ?? 0,
                candidates: periods,
                confirmedRemovals,
            });
            if (result.ok) {
                router.push(managePath);
                return;
            }
            setError(result.message);
        } catch (e) {
            console.error(e);
            setError('保存に失敗しました');
        }
        setIsSaving(false);
    };

    return (
        <form onSubmit={handleSave} className="space-y-6">
            <Card as="section" className="space-y-5">
                <CardHeader
                    title="候補日"
                    description="開始日時の順に並べて表示します。終了日時が決まっていないときは、空欄にしてください。"
                />
                <Alert tone={hasResponses ? 'warn' : 'default'}>
                    <p>候補日は、回答が届いた後も追加・削除できます。</p>
                    <ul className="mt-1 list-disc space-y-1 pl-5">
                        <li>追加した候補日は、回答済みの人には「未回答」と表示されます。案内メールを送ると、もう一度回答してもらえます。</li>
                        <li>回答が届いた候補日の日時は変更できません。変えたいときは、その候補日を削除して、新しく追加してください。</li>
                    </ul>
                </Alert>
                <ol className="space-y-4">
                    {candidates.map((candidate, index) => (
                        <CandidateFields
                            key={candidate.key}
                            number={index + 1}
                            candidate={candidate}
                            disabled={isSaving}
                            onChange={(change) => updateCandidate(candidate.key, change)}
                            onRemove={candidates.length > 1 ? () => void removeCandidate(candidate) : undefined}
                        />
                    ))}
                </ol>
                <Button
                    variant="secondary"
                    onClick={addCandidate}
                    disabled={isSaving || candidates.length >= MAX_CANDIDATES}
                >
                    候補日を追加
                </Button>
                <Message tone="muted">追加すると、直前の候補日の翌日が入ります。最大{MAX_CANDIDATES}件まで追加できます。</Message>
            </Card>

            <Card as="section" className="space-y-5">
                <CardHeader title="案内" />
                <Field label="説明" hint="回答ページと案内メールに記載します。">
                    <Textarea
                        value={description}
                        onChange={(event) => setDescription(event.target.value)}
                        rows={3}
                        maxLength={2000}
                        disabled={isSaving}
                    />
                </Field>
                <Field label="締切" hint="参加者は、締切まで回答を修正できます。空欄の場合は、受付を終了するまで回答できます。">
                    <Input
                        type="datetime-local"
                        value={closesAt}
                        onChange={(event) => setClosesAt(event.target.value)}
                        disabled={isSaving}
                        className="sm:w-64"
                    />
                </Field>
            </Card>

            {error && <Alert tone="error">{error}</Alert>}
            <div className="flex flex-wrap gap-3">
                <Button type="submit" disabled={isSaving}>{isSaving ? '保存中…' : '保存'}</Button>
                <ButtonLink href={managePath}>キャンセル</ButtonLink>
            </div>
        </form>
    );
}

/** 1つの候補日の入力欄 */
function CandidateFields({ number, candidate, disabled, onChange, onRemove }: {
    number: number;
    candidate: CandidateDraft;
    disabled: boolean;
    onChange: (change: Partial<CandidateDraft>) => void;
    /** 候補日を削除する（削除できない場合は省略する） */
    onRemove?: () => void;
}) {
    const isAnswered = candidate.answerCount > 0;
    return (
        <li>
            <fieldset className="rounded-md border p-4" disabled={disabled}>
                <legend className="px-1 text-sm font-bold">候補日{number}</legend>
                <div className="flex flex-col gap-4 sm:flex-row sm:items-end">
                    <Field label="開始日時" required className="min-w-0 flex-1">
                        <Input
                            type="datetime-local"
                            value={candidate.startsAt}
                            onChange={(event) => onChange({ startsAt: event.target.value })}
                            disabled={isAnswered}
                        />
                    </Field>
                    <Field label="終了日時" className="min-w-0 flex-1">
                        <Input
                            type="datetime-local"
                            value={candidate.endsAt}
                            onChange={(event) => onChange({ endsAt: event.target.value })}
                            disabled={isAnswered}
                        />
                    </Field>
                    <Button
                        variant="danger"
                        aria-label={`候補日${number}を削除`}
                        onClick={onRemove}
                        disabled={!onRemove}
                        className="self-end"
                    >
                        <Trash2 aria-hidden="true" className="h-4 w-4" />
                    </Button>
                </div>
                {isAnswered && (
                    <p className="mt-2 text-xs text-muted-foreground">
                        {candidate.answerCount} 名が回答済みのため、日時は変更できません。
                    </p>
                )}
            </fieldset>
        </li>
    );
}
