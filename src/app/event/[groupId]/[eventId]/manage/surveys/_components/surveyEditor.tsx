// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import cuid from 'cuid';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { saveSurvey } from '../actions';
import QuestionEditor from './questionEditor';
import { Button, ButtonLink } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { Field, Input, Select, Textarea } from '@/components/ui/form';
import { Alert } from '@/components/ui/message';
import { parseDateTimeInputValue, toDateTimeInputValue } from '@/utils/dateTime';
import { QUESTIONNAIRE_TYPE_LABELS } from '@/utils/questionnaireLabels';

import type { ManagedSurvey } from '../data';
import type { QuestionDraft } from './questionEditor';
import type { Question, QuestionnaireType } from '@/utils/questionnaire';
import type { FormEvent } from 'react';

function createOption() {
    return { id: cuid(), label: '' };
}

function createQuestion(): QuestionDraft {
    return { id: cuid(), type: 'single', label: '', required: false, options: [createOption(), createOption()] };
}

function toDraft(question: Question): QuestionDraft {
    return { ...question, options: question.type === 'text' ? [createOption(), createOption()] : question.options };
}

function toQuestion({ options, type, ...question }: QuestionDraft): Question {
    return type === 'text' ? { ...question, type } : { ...question, type, options };
}

/** アンケートの作成・編集フォーム */
export default function SurveyEditor({ groupId, eventId, survey }: {
    groupId: string;
    eventId: string;
    /** 編集するアンケート（新しく作成する場合は null） */
    survey: ManagedSurvey | null;
}) {
    const router = useRouter();
    const [type, setType] = useState<QuestionnaireType>(survey?.type ?? 'PRE_EVENT');
    const [title, setTitle] = useState(survey?.questionnaire.title ?? '');
    const [description, setDescription] = useState(survey?.questionnaire.description ?? '');
    const [closesAt, setClosesAt] = useState(toDateTimeInputValue(survey?.closesAt ?? null));
    const [questions, setQuestions] = useState<QuestionDraft[]>(
        () => survey?.questionnaire.questions.map((question) => toDraft(question)) ?? [createQuestion()],
    );
    const [isSaving, setIsSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const listPath = `/event/${groupId}/${eventId}/manage/surveys`;
    const hasResponses = survey !== null && survey.responseCount > 0;

    const moveQuestion = (index: number, offset: -1 | 1) => {
        setQuestions((previous) => {
            const next = [...previous];
            [next[index], next[index + offset]] = [next[index + offset], next[index]];
            return next;
        });
    };

    const handleSave = async (event: FormEvent) => {
        event.preventDefault();
        setIsSaving(true);
        setError(null);
        try {
            const result = await saveSurvey(groupId, eventId, survey?.id ?? null, {
                type,
                title,
                description,
                closesAt: parseDateTimeInputValue(closesAt)?.toISOString() ?? null,
                questions: questions.map((question) => toQuestion(question)),
            });
            if (result.ok) {
                router.push(`${listPath}/${result.data.surveyId}`);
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
                <CardHeader title="基本情報" />
                <Field label="種類">
                    <Select
                        value={type}
                        onChange={(event) => setType(event.target.value as QuestionnaireType)}
                        disabled={isSaving}
                        className="sm:w-64"
                    >
                        {(Object.keys(QUESTIONNAIRE_TYPE_LABELS) as QuestionnaireType[]).map((value) => (
                            <option key={value} value={value}>{QUESTIONNAIRE_TYPE_LABELS[value]}</option>
                        ))}
                    </Select>
                </Field>
                <Field label="タイトル" required>
                    <Input
                        value={title}
                        onChange={(event) => setTitle(event.target.value)}
                        maxLength={100}
                        disabled={isSaving}
                        placeholder="例: 懇親会についてのアンケート"
                    />
                </Field>
                <Field label="説明">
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

            <section aria-label="設問" className="space-y-4">
                {hasResponses ? (
                    <Alert tone="warn">
                        すでに回答が届いているため、設問は変更できません。
                        種類・タイトル・説明・締切は変更できます。
                    </Alert>
                ) : (
                    <Alert>回答されると設問は編集できません。</Alert>
                )}
                {questions.map((question, index) => (
                    <QuestionEditor
                        key={question.id}
                        number={index + 1}
                        question={question}
                        disabled={isSaving || hasResponses}
                        createOption={createOption}
                        onChange={(changed) => setQuestions((previous) => (
                            previous.map((item) => (item.id === changed.id ? changed : item))
                        ))}
                        onMoveUp={index > 0 ? () => moveQuestion(index, -1) : undefined}
                        onMoveDown={index < questions.length - 1 ? () => moveQuestion(index, 1) : undefined}
                        onRemove={questions.length > 1
                            ? () => setQuestions((previous) => previous.filter(({ id }) => id !== question.id))
                            : undefined}
                    />
                ))}
                {!hasResponses && (
                    <Button
                        variant="secondary"
                        onClick={() => setQuestions((previous) => [...previous, createQuestion()])}
                        disabled={isSaving || questions.length >= 50}
                    >
                        設問を追加
                    </Button>
                )}
            </section>

            {error && <Alert tone="error">{error}</Alert>}
            <div className="flex flex-wrap gap-3">
                <Button type="submit" disabled={isSaving}>{isSaving ? '保存中…' : '保存'}</Button>
                <ButtonLink href={survey ? `${listPath}/${survey.id}` : listPath}>キャンセル</ButtonLink>
            </div>
        </form>
    );
}
