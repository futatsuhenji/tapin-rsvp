// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import { Badge } from '@/components/ui/badge';
import { Message } from '@/components/ui/message';
import { formatDateTime } from '@/utils/dateTime';
import { describeAnswer } from '@/utils/questionnaire';
import { QUESTION_TYPE_LABELS } from '@/utils/questionnaireLabels';

import type { NamedResponse } from '../data';
import type { Question } from '@/utils/questionnaire';

/** 設問ごとの集計と、回答者の一覧 */
export default function SurveyResults({ questions, responses }: {
    questions: readonly Question[];
    responses: readonly NamedResponse[];
}) {
    return (
        <>
            <ol className="mt-5 divide-y border-t">
                {questions.map((question, index) => {
                    const answered = responses.filter(({ answers }) => describeAnswer(question, answers).length > 0);
                    return (
                        <li key={question.id} className="py-6">
                            <h3 className="font-bold wrap-anywhere">{index + 1}. {question.label}</h3>
                            <p className="mt-1 flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
                                <span>{QUESTION_TYPE_LABELS[question.type]}</span>
                                {question.required && <Badge>必須</Badge>}
                                <span>{answered.length} 名が回答</span>
                            </p>
                            {question.type === 'text'
                                ? <TextAnswers question={question} responses={answered} />
                                : <OptionCounts question={question} responses={answered} />}
                        </li>
                    );
                })}
            </ol>
            {responses.length > 0 && (
                <details className="border-t pt-4 text-sm">
                    <summary className="font-bold">回答した人（{responses.length} 名）</summary>
                    <ul className="mt-3 space-y-2">
                        {responses.map((response) => (
                            <li key={response.userId} className="flex flex-wrap justify-between gap-x-4">
                                <span className="wrap-anywhere">{response.name}（{response.email}）</span>
                                <span className="text-muted-foreground">
                                    {formatDateTime(response.updatedAt.toISOString())}
                                </span>
                            </li>
                        ))}
                    </ul>
                </details>
            )}
        </>
    );
}

/** 選択肢ごとの件数と、選んだ人の名前 */
function OptionCounts({ question, responses }: {
    question: Extract<Question, { options: unknown }>;
    /** この設問に回答した人の回答 */
    responses: readonly NamedResponse[];
}) {
    return (
        <ul className="mt-4 space-y-4">
            {question.options.map((option) => {
                const selected = responses.filter(({ answers }) => [answers[question.id]].flat().includes(option.id));
                const percentage = responses.length === 0 ? 0 : Math.round((selected.length / responses.length) * 100);
                return (
                    <li key={option.id} className="text-sm">
                        <div className="flex items-baseline justify-between gap-4">
                            <span className="wrap-anywhere">{option.label}</span>
                            <span className="shrink-0 tabular-nums">
                                <span className="font-bold">{selected.length} 名</span>
                                <span className="ml-2 inline-block w-12 text-right text-muted-foreground">
                                    {percentage}%
                                </span>
                            </span>
                        </div>
                        <div aria-hidden="true" className="mt-1.5 h-2 forced-color-adjust-none rounded-sm bg-secondary">
                            <div className="h-full rounded-sm bg-primary" style={{ width: `${percentage}%` }} />
                        </div>
                        {selected.length > 0 && (
                            <details className="mt-1.5 text-muted-foreground">
                                <summary>選んだ人</summary>
                                <p className="mt-1 wrap-anywhere text-foreground">
                                    {selected.map(({ name }) => name).join('、')}
                                </p>
                            </details>
                        )}
                    </li>
                );
            })}
        </ul>
    );
}

/** 自由記述の一覧 */
function TextAnswers({ question, responses }: { question: Question; responses: readonly NamedResponse[] }) {
    if (responses.length === 0) return <Message tone="muted" className="mt-3">回答はまだありません。</Message>;
    return (
        <ul className="mt-4 max-h-96 space-y-4 overflow-y-auto">
            {responses.map((response) => (
                <li key={response.userId} className="border-l-2 pl-3 text-sm">
                    <p className="text-muted-foreground wrap-anywhere">{response.name}</p>
                    <p className="mt-0.5 leading-relaxed whitespace-pre-wrap wrap-anywhere">
                        {describeAnswer(question, response.answers).join('\n')}
                    </p>
                </li>
            ))}
        </ul>
    );
}
