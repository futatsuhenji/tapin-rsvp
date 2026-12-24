// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { ArrowDown, ArrowUp, Trash2, X } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Checkbox, Field, Input, Select } from '@/components/ui/form';
import { QUESTION_TYPE_LABELS } from '@/utils/questionnaireLabels';

import type { QuestionType } from '@/utils/questionnaire';

type OptionDraft = { id: string; label: string };

/** 編集中の設問（形式を切り替えても選択肢の入力が消えないよう、自由記述でも選択肢を保持する） */
export type QuestionDraft = {
    id: string;
    type: QuestionType;
    label: string;
    required: boolean;
    options: OptionDraft[];
};

/** アンケートの1つの設問の編集 */
export default function QuestionEditor({
    number,
    question,
    disabled,
    createOption,
    onChange,
    onMoveUp,
    onMoveDown,
    onRemove,
}: {
    number: number;
    question: QuestionDraft;
    disabled: boolean;
    createOption: () => OptionDraft;
    onChange: (question: QuestionDraft) => void;
    /** 並べ替え・削除（行えない場合は省略する） */
    onMoveUp?: () => void;
    onMoveDown?: () => void;
    onRemove?: () => void;
}) {
    const { options } = question;

    return (
        <Card as="section" aria-label={`設問${number}`} className="space-y-5">
            <div className="flex items-center justify-between gap-3">
                <h2 className="font-bold">設問{number}</h2>
                {!disabled && (
                    <div className="flex gap-1">
                        <Button
                            variant="ghost"
                            size="sm"
                            aria-label={`設問${number}を上に移動`}
                            onClick={onMoveUp}
                            disabled={!onMoveUp}
                        >
                            <ArrowUp aria-hidden="true" className="h-4 w-4" />
                        </Button>
                        <Button
                            variant="ghost"
                            size="sm"
                            aria-label={`設問${number}を下に移動`}
                            onClick={onMoveDown}
                            disabled={!onMoveDown}
                        >
                            <ArrowDown aria-hidden="true" className="h-4 w-4" />
                        </Button>
                        <Button
                            variant="danger"
                            size="sm"
                            aria-label={`設問${number}を削除`}
                            onClick={onRemove}
                            disabled={!onRemove}
                        >
                            <Trash2 aria-hidden="true" className="h-4 w-4" />
                        </Button>
                    </div>
                )}
            </div>
            <Field label="質問" required>
                <Input
                    value={question.label}
                    onChange={(event) => onChange({ ...question, label: event.target.value })}
                    maxLength={200}
                    disabled={disabled}
                />
            </Field>
            <Field label="回答の形式">
                <Select
                    value={question.type}
                    onChange={(event) => onChange({ ...question, type: event.target.value as QuestionType })}
                    disabled={disabled}
                    className="sm:w-64"
                >
                    {(Object.keys(QUESTION_TYPE_LABELS) as QuestionType[]).map((type) => (
                        <option key={type} value={type}>{QUESTION_TYPE_LABELS[type]}</option>
                    ))}
                </Select>
            </Field>
            {question.type !== 'text' && (
                <Field as="div" label="選択肢" required>
                    <ul className="space-y-2">
                        {options.map((option, index) => (
                            <li key={option.id} className="flex items-center gap-2">
                                <Input
                                    aria-label={`設問${number}の選択肢${index + 1}`}
                                    value={option.label}
                                    onChange={(event) => onChange({
                                        ...question,
                                        options: options.map((item) => (
                                            item.id === option.id ? { ...item, label: event.target.value } : item
                                        )),
                                    })}
                                    maxLength={100}
                                    disabled={disabled}
                                />
                                {!disabled && (
                                    <Button
                                        variant="danger"
                                        size="sm"
                                        aria-label={`設問${number}の選択肢${index + 1}を削除`}
                                        onClick={() => onChange({
                                            ...question,
                                            options: options.filter(({ id }) => id !== option.id),
                                        })}
                                        disabled={options.length <= 2}
                                    >
                                        <X aria-hidden="true" className="h-4 w-4" />
                                    </Button>
                                )}
                            </li>
                        ))}
                    </ul>
                    {!disabled && (
                        <Button
                            variant="ghost"
                            size="sm"
                            className="mt-2"
                            onClick={() => onChange({ ...question, options: [...options, createOption()] })}
                            disabled={options.length >= 30}
                        >
                            選択肢を追加
                        </Button>
                    )}
                </Field>
            )}
            <Checkbox
                checked={question.required}
                onChange={(event) => onChange({ ...question, required: event.target.checked })}
                disabled={disabled}
            >
                回答を必須にする
            </Checkbox>
        </Card>
    );
}
