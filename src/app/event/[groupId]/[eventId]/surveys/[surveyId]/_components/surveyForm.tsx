// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useState } from 'react';

import { submitSurveyResponse } from '../actions';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Textarea } from '@/components/ui/form';
import { Alert, Message } from '@/components/ui/message';
import { cn } from '@/lib/utils';
import { formatDateTime } from '@/utils/dateTime';
import { NAMED_RESPONSE_NOTICE } from '@/utils/questionnaireLabels';

import type { Question, Questionnaire, QuestionnaireAnswers } from '@/utils/questionnaire';
import type { FormEvent } from 'react';

/** アンケートの回答フォーム（受付終了後は、自分の回答の確認のみ行える） */
export default function SurveyForm({
    groupId,
    eventId,
    surveyId,
    questionnaire,
    respondent,
    initialAnswers,
    respondedAt,
    closed,
}: {
    groupId: string;
    eventId: string;
    surveyId: string;
    questionnaire: Questionnaire;
    respondent: { name: string; email: string };
    initialAnswers: QuestionnaireAnswers | null;
    /** 前回の回答日時（未回答の場合は null） */
    respondedAt: string | null;
    closed: boolean;
}) {
    const [answers, setAnswers] = useState<QuestionnaireAnswers>(initialAnswers ?? {});
    const [isSaving, setIsSaving] = useState(false);
    const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);

    const submitLabel = respondedAt ? '回答を修正' : '回答を送信';

    const handleSubmit = async (event: FormEvent) => {
        event.preventDefault();
        setIsSaving(true);
        setResult(null);
        try {
            const response = await submitSurveyResponse(groupId, eventId, surveyId, {
                revision: questionnaire.revision,
                answers,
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
                <p>{NAMED_RESPONSE_NOTICE}</p>
                <p className="mt-1 wrap-anywhere">
                    回答者: <span className="font-bold">{respondent.name}</span>（{respondent.email}）
                </p>
            </Alert>
            {closed && (
                <Alert tone="warn">
                    受付を終了しました。{respondedAt ? '回答は変更できません。' : '回答の送信はできません。'}
                </Alert>
            )}

            {questionnaire.questions.map((question, index) => (
                <QuestionField
                    key={question.id}
                    number={index + 1}
                    question={question}
                    answer={answers[question.id]}
                    disabled={isSaving || closed}
                    onChange={(answer) => {
                        setAnswers((previous) => ({ ...previous, [question.id]: answer }));
                        setResult(null);
                    }}
                />
            ))}

            {!closed && (
                <div>
                    <Button type="submit" size="lg" className="w-full sm:w-auto" disabled={isSaving}>
                        {isSaving ? '保存中…' : submitLabel}
                    </Button>
                    <div role="status">
                        {result && (
                            <Alert tone={result.ok ? 'success' : 'error'} className="mt-4">{result.message}</Alert>
                        )}
                    </div>
                </div>
            )}
            {respondedAt && (
                <Message tone="muted">
                    {formatDateTime(respondedAt)} に回答しました。{!closed && '受付が終わるまで、何度でも修正できます。'}
                </Message>
            )}
        </form>
    );
}

/** 1つの質問と回答欄 */
function QuestionField({ number, question, answer, disabled, onChange }: {
    number: number;
    question: Question;
    answer: string | string[] | undefined;
    disabled: boolean;
    onChange: (answer: string | string[]) => void;
}) {
    const legend = (
        <>
            {number}. {question.label}
            {question.required && <span className="ml-2 text-xs font-normal text-destructive">必須</span>}
        </>
    );

    if (question.type === 'text') {
        return (
            <Card as="section">
                <label>
                    <span className="block font-bold wrap-anywhere">{legend}</span>
                    <Textarea
                        className="mt-3"
                        rows={4}
                        maxLength={2000}
                        value={answer ?? ''}
                        onChange={(event) => onChange(event.target.value)}
                        required={question.required}
                        disabled={disabled}
                    />
                </label>
            </Card>
        );
    }

    const { type, options } = question;
    const selected = [answer ?? []].flat();
    return (
        <Card as="section">
            <fieldset disabled={disabled}>
                <legend className="font-bold wrap-anywhere">{legend}</legend>
                {type === 'multiple' && <p className="mt-1 text-sm text-muted-foreground">あてはまるものをすべて選んでください</p>}
                <div className="mt-3 divide-y rounded-md border border-input">
                    {options.map((option) => (
                        <label
                            key={option.id}
                            className={cn(
                                'flex min-h-12 cursor-pointer items-center gap-3 px-4 py-2.5',
                                'first:rounded-t-md last:rounded-b-md hover:bg-muted',
                                'has-checked:bg-accent has-disabled:cursor-not-allowed',
                                'has-focus-visible:outline-2 has-focus-visible:outline-ring',
                            )}
                        >
                            <input
                                type={type === 'single' ? 'radio' : 'checkbox'}
                                name={question.id}
                                checked={selected.includes(option.id)}
                                onChange={(event) => {
                                    if (type === 'single') onChange(option.id);
                                    else if (event.target.checked) onChange([...selected, option.id]);
                                    else onChange(selected.filter((id) => id !== option.id));
                                }}
                                required={type === 'single' && question.required}
                                className="h-5 w-5 shrink-0 accent-primary outline-none"
                            />
                            <span className="wrap-anywhere">{option.label}</span>
                        </label>
                    ))}
                </div>
                {type === 'single' && !question.required && selected.length > 0 && !disabled && (
                    <Button variant="ghost" size="sm" className="mt-2" onClick={() => onChange('')}>選択を取り消す</Button>
                )}
            </fieldset>
        </Card>
    );
}
