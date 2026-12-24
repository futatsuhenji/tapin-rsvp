// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import 'server-only';

// 事前・事後アンケートの内容（`surveys.data`）と回答（`survey_responses.data`）の形式。

import { z } from 'zod';

import { SurveyType } from '@/db/enums';
import { logger } from '@/lib/logger';
import { failure, success } from '@/utils/action';

import type { ActionResult } from '@/utils/action';


/** 設問に回答する形式のアンケートの種別（日程調整は含まない） */
export const QUESTIONNAIRE_TYPES = [SurveyType.PRE_EVENT, SurveyType.POST_EVENT] as const;
export type QuestionnaireType = (typeof QUESTIONNAIRE_TYPES)[number];

/** 自由記述の最大文字数 */
export const MAX_TEXT_ANSWER_LENGTH = 2000;


/** 設問・選択肢のID（画面で発行したCUID。`constructor` などのプロパティ名と重ならない長さに限る） */
const idSchema = z.string().regex(/^[a-z0-9]{20,40}$/);

function hasNoDuplicates(values: string[]): boolean {
    return new Set(values).size === values.length;
}

const questionBase = {
    id: idSchema,
    label: z.string().trim().min(1, '質問を入力してください').max(200, '質問は200文字以内で入力してください'),
    required: z.boolean(),
};

const optionsSchema = z
    .array(z.object({
        id: idSchema,
        label: z.string().trim().min(1, '空の選択肢があります').max(100, '選択肢は100文字以内で入力してください'),
    }))
    .min(2, '選択肢を2つ以上入力してください')
    .max(30, '選択肢は30個までです')
    .refine((options) => hasNoDuplicates(options.map(({ label }) => label)), '同じ選択肢があります')
    .refine((options) => hasNoDuplicates(options.map(({ id }) => id)), '選択肢が正しくありません');

const questionsSchema = z
    .array(z.discriminatedUnion('type', [
        z.object({ ...questionBase, type: z.literal('single'), options: optionsSchema }),
        z.object({ ...questionBase, type: z.literal('multiple'), options: optionsSchema }),
        z.object({ ...questionBase, type: z.literal('text') }),
    ]))
    .min(1, '設問を1つ以上追加してください')
    .max(50, '設問は50問までです')
    .refine((questions) => hasNoDuplicates(questions.map(({ id }) => id)), '設問が正しくありません');

const contentSchema = z.object({
    title: z.string().trim().min(1, 'タイトルを入力してください').max(100, 'タイトルは100文字以内で入力してください'),
    description: z.string().trim().max(2000, '説明は2000文字以内で入力してください'),
    questions: questionsSchema,
});

/** `surveys.data` の形式 */
const questionnaireSchema = contentSchema.extend({
    /** 設問を変更するたびに増える番号（回答の入力中に設問が変わったことを検出するために用いる） */
    revision: z.number().int().positive(),
});

/** 設問のIDごとの回答（single: 選択肢のID、multiple: 選択肢のIDの配列、text: 文字列）。未回答の設問は含まない */
const answersSchema = z.record(idSchema, z.union([z.string(), z.array(z.string())]));

/** `survey_responses.data` の形式 */
const responseSchema = z.object({ answers: answersSchema });

export type QuestionnaireContent = z.infer<typeof contentSchema>;
export type Questionnaire = z.infer<typeof questionnaireSchema>;
export type Question = Questionnaire['questions'][number];
export type QuestionType = Question['type'];
export type QuestionnaireAnswers = z.infer<typeof answersSchema>;


/**
 * DBから読み出したアンケートの内容を検証する。
 *
 * @param data - `surveys.data` の値
 * @returns アンケートの内容（形式が正しくない場合は null）
 */
export function parseQuestionnaire(data: unknown): Questionnaire | null {
    const parsed = questionnaireSchema.safeParse(data);
    if (parsed.success) return parsed.data;
    logger.error({ err: parsed.error }, 'Invalid survey data');
    return null;
}


/**
 * DBから読み出した回答を検証する。
 *
 * @param data - `survey_responses.data` の値
 * @returns 設問のIDごとの回答（形式が正しくない場合は null）
 */
export function parseQuestionnaireAnswers(data: unknown): QuestionnaireAnswers | null {
    const parsed = responseSchema.safeParse(data);
    if (parsed.success) return parsed.data.answers;
    logger.error({ err: parsed.error }, 'Invalid survey response data');
    return null;
}


/**
 * 管理者が入力したアンケートの内容を検証する。
 *
 * @param input - 入力された内容
 * @returns 検証済みの内容、または修正が必要な箇所を示すメッセージ
 */
export function validateQuestionnaireContent(input: unknown): ActionResult<QuestionnaireContent> {
    const parsed = contentSchema.safeParse(input);
    if (parsed.success) return success(parsed.data);
    const { path, message } = parsed.error.issues[0];
    return failure(path[0] === 'questions' && typeof path[1] === 'number' ? `設問${path[1] + 1}: ${message}` : message);
}


/**
 * 1つの設問への回答を検証し、保存する値に変換する。
 *
 * @param question - 設問
 * @param answer - 入力された回答
 * @returns 保存する値（未回答の場合は null）、または修正が必要な内容を示すメッセージ
 */
function validateAnswer(
    question: Question,
    answer: string | string[] | undefined,
): ActionResult<string | string[] | null> {
    const invalid = failure('回答の形式が正しくありません');
    if (answer === undefined || answer.length === 0) return success(null);
    if (question.type === 'text') {
        if (typeof answer !== 'string') return invalid;
        const text = answer.trim();
        if (text.length > MAX_TEXT_ANSWER_LENGTH) return failure(`${MAX_TEXT_ANSWER_LENGTH}文字以内で入力してください`);
        return success(text || null);
    }
    const optionIds = question.options.map(({ id }) => id);
    if (question.type === 'single') {
        return typeof answer === 'string' && optionIds.includes(answer) ? success(answer) : invalid;
    }
    if (typeof answer === 'string' || answer.some((id) => !optionIds.includes(id))) return invalid;
    // 設問での並び順に揃え、重複を除く
    return success(optionIds.filter((id) => answer.includes(id)));
}


/**
 * 参加者が入力した回答を検証し、`survey_responses.data` に保存する値に変換する。
 *
 * @param questionnaire - 現在のアンケートの内容
 * @param input - 入力された回答と、回答画面に表示していた設問の `revision`
 * @returns 保存する値、または修正が必要な箇所を示すメッセージ
 */
export function buildQuestionnaireResponse(
    questionnaire: Questionnaire,
    input: unknown,
): ActionResult<z.infer<typeof responseSchema>> {
    const parsed = z.object({ revision: z.number(), answers: answersSchema }).safeParse(input);
    if (!parsed.success) return failure('回答の形式が正しくありません');
    const { revision, answers } = parsed.data;
    const questionIds = new Set(questionnaire.questions.map(({ id }) => id));
    if (revision !== questionnaire.revision || Object.keys(answers).some((id) => !questionIds.has(id))) {
        return failure('設問が変更されました。ページを読み込み直してから、もう一度回答してください');
    }

    const result: QuestionnaireAnswers = {};
    for (const [index, question] of questionnaire.questions.entries()) {
        const answer = validateAnswer(question, answers[question.id]);
        if (!answer.ok) return failure(`質問${index + 1}: ${answer.message}`);
        if (answer.data !== null) result[question.id] = answer.data;
        else if (question.required) return failure(`質問${index + 1}は必須です`);
    }
    return success({ answers: result });
}


/**
 * 回答を、画面やCSVに表示する文字列の配列に変換する。
 *
 * @param question - 設問
 * @param answers - 設問のIDごとの回答
 * @returns 自由記述の文、または選んだ選択肢（未回答の場合は空の配列）
 */
export function describeAnswer(question: Question, answers: QuestionnaireAnswers): string[] {
    const answer = [answers[question.id] ?? []].flat();
    if (question.type === 'text') return answer;
    return question.options.filter(({ id }) => answer.includes(id)).map(({ label }) => label);
}
