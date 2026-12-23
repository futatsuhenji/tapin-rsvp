// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useState } from 'react';

import { submitScheduleResponse } from '../actions';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Field, Textarea } from '@/components/ui/form';
import { Alert, Message } from '@/components/ui/message';
import { cn } from '@/lib/utils';
import { formatDateTime } from '@/utils/dateTime';
import {
    MAX_SCHEDULE_COMMENT_LENGTH,
    NAMED_SCHEDULE_NOTICE,
    SCHEDULE_CHOICES,
    formatPeriod,
} from '@/utils/scheduleLabels';

import type { ScheduleCandidate, ScheduleChoice, ScheduleResponse } from '@/utils/schedule';
import type { FormEvent } from 'react';

/** 日程調整の回答フォーム（受付終了後は、自分の回答の確認のみ行える） */
export default function ScheduleForm({
    groupId,
    eventId,
    surveyId,
    candidates,
    respondent,
    savedResponse,
    respondedAt,
    status,
}: {
    groupId: string;
    eventId: string;
    surveyId: string;
    candidates: readonly ScheduleCandidate[];
    respondent: { name: string; email: string };
    /** 保存済みの回答（未回答の場合は null） */
    savedResponse: ScheduleResponse | null;
    /** 前回の回答日時（未回答の場合は null） */
    respondedAt: string | null;
    status: 'open' | 'closed' | 'decided';
}) {
    const [answers, setAnswers] = useState<Record<string, ScheduleChoice>>(savedResponse?.answers ?? {});
    const [comment, setComment] = useState(savedResponse?.comment ?? '');
    const [isSaving, setIsSaving] = useState(false);
    const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);

    const isOpen = status === 'open';
    const submitLabel = respondedAt ? '回答を修正' : '回答を送信';
    // 回答した後に追加された候補日
    const addedIds = new Set(
        savedResponse ? candidates.filter(({ id }) => !(id in savedResponse.answers)).map(({ id }) => id) : [],
    );

    const handleSubmit = async (event: FormEvent) => {
        event.preventDefault();
        setIsSaving(true);
        setResult(null);
        try {
            const response = await submitScheduleResponse(groupId, eventId, surveyId, {
                // 削除された候補日への回答は送らない
                answers: Object.fromEntries(candidates
                    .filter(({ id }) => id in answers)
                    .map(({ id }) => [id, answers[id]])),
                comment,
            });
            setResult(response.ok ? { ok: true, message: '回答を保存しました' } : response);
        } catch (e) {
            console.error(e);
            setResult({ ok: false, message: '回答を保存できませんでした。時間をおいてもう一度お試しください。' });
        }
        setIsSaving(false);
    };

    return (
        <form onSubmit={handleSubmit} className="space-y-6">
            <Alert tone="info">
                <p>{NAMED_SCHEDULE_NOTICE}</p>
                <p className="mt-1 wrap-anywhere">
                    回答者: <span className="font-bold">{respondent.name}</span>（{respondent.email}）
                </p>
            </Alert>
            {!isOpen && (
                <Alert tone="warn">
                    受付を終了しました。{respondedAt ? '回答は変更できません。' : '回答の送信はできません。'}
                </Alert>
            )}
            {isOpen && addedIds.size > 0 && (
                <Alert tone="warn">
                    前回の回答の後に、候補日が追加されました。「未回答」の候補日に回答してください。
                </Alert>
            )}

            <Card as="section">
                <h2 className="text-lg font-bold">候補日のご都合</h2>
                <dl className="mt-3 space-y-1 text-sm leading-relaxed">
                    {SCHEDULE_CHOICES.map(({ value, symbol, label, description }) => (
                        <div key={value} className="flex gap-2">
                            <dt className="shrink-0 font-bold">
                                <span aria-hidden="true" className="mr-1 inline-block w-5 text-center">{symbol}</span>
                                {label}
                            </dt>
                            {value === 'maybe' && <dd className="text-muted-foreground">{description}</dd>}
                        </div>
                    ))}
                </dl>
                <div className="mt-5 divide-y border-t">
                    {candidates.map((candidate) => (
                        <CandidateField
                            key={candidate.id}
                            candidate={candidate}
                            answer={answers[candidate.id]}
                            isAdded={addedIds.has(candidate.id)}
                            disabled={isSaving || !isOpen}
                            onChange={(choice) => {
                                setAnswers((previous) => ({ ...previous, [candidate.id]: choice }));
                                setResult(null);
                            }}
                        />
                    ))}
                </div>
            </Card>

            <Card as="section">
                <Field label="コメント（任意）">
                    <Textarea
                        rows={3}
                        maxLength={MAX_SCHEDULE_COMMENT_LENGTH}
                        value={comment}
                        onChange={(event) => {
                            setComment(event.target.value);
                            setResult(null);
                        }}
                        disabled={isSaving || !isOpen}
                        placeholder={isOpen ? '例: 10日は19時以降なら参加できます' : undefined}
                    />
                </Field>
            </Card>

            <div>
                {isOpen && (
                    <Button type="submit" size="lg" className="w-full sm:w-auto" disabled={isSaving}>
                        {isSaving ? '保存中…' : submitLabel}
                    </Button>
                )}
                <div role="status">
                    {result && (
                        <Alert tone={result.ok ? 'success' : 'error'} className={cn(isOpen && 'mt-4')}>
                            {result.message}
                        </Alert>
                    )}
                </div>
            </div>
            {respondedAt && (
                <Message tone="muted">
                    {formatDateTime(respondedAt)} に回答しました。{isOpen && '受付が終わるまで、何度でも修正できます。'}
                </Message>
            )}
        </form>
    );
}

/** 1つの候補日への回答欄 */
function CandidateField({ candidate, answer, isAdded, disabled, onChange }: {
    candidate: ScheduleCandidate;
    answer: ScheduleChoice | undefined;
    /** 前回の回答の後に追加された候補日か */
    isAdded: boolean;
    disabled: boolean;
    onChange: (choice: ScheduleChoice) => void;
}) {
    return (
        <fieldset disabled={disabled} className="py-5 last:pb-0">
            <legend className="float-left mb-3 w-full font-bold">
                {formatPeriod(candidate)}
                {isAdded && <Badge tone="amber" className="ml-3">未回答</Badge>}
            </legend>
            <div className="clear-both grid grid-cols-3 gap-2">
                {SCHEDULE_CHOICES.map(({ value, symbol, label }) => (
                    <label
                        key={value}
                        className={cn(
                            'flex min-h-16 cursor-pointer flex-col items-center justify-center gap-0.5',
                            'rounded-md border border-input px-1 py-2 text-center hover:bg-muted',
                            'has-disabled:cursor-not-allowed has-checked:border-primary has-checked:bg-accent',
                            'has-checked:ring-1 has-checked:ring-primary',
                            'has-focus-visible:outline-2 has-focus-visible:outline-offset-2 outline-ring',
                        )}
                    >
                        <span className="flex items-center gap-2">
                            <input
                                type="radio"
                                name={candidate.id}
                                value={value}
                                checked={answer === value}
                                onChange={() => onChange(value)}
                                required
                                className="h-4 w-4 shrink-0 accent-primary outline-none"
                            />
                            <span aria-hidden="true" className="text-xl leading-none font-bold">{symbol}</span>
                        </span>
                        <span className="text-xs">{label}</span>
                    </label>
                ))}
            </div>
        </fieldset>
    );
}
