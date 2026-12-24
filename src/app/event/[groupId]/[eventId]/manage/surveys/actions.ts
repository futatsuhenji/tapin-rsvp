// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use server';

import { isDeepStrictEqual } from 'node:util';

import { eq } from 'drizzle-orm';
import { refresh } from 'next/cache';
import { z } from 'zod';

import { events, surveyResponses, surveys } from '@/db/schema';
import { getDatabase } from '@/lib/database';
import { failure, requireEventManager, success } from '@/utils/action';
import { buildAttendanceAuthUrl, buildSurveyPath } from '@/utils/attendance';
import { formatDateTime } from '@/utils/dateTime';
import { buildSurveyMail } from '@/utils/mailTemplates';
import { QUESTIONNAIRE_TYPES, parseQuestionnaire, validateQuestionnaireContent } from '@/utils/questionnaire';
import { NAMED_RESPONSE_NOTICE } from '@/utils/questionnaireLabels';
import {
    findSurvey,
    findSurveyRecipients,
    lockSurvey,
    selectSurveyRecipients,
    sendSurveyMails,
} from '@/utils/survey';
import { getSurveyStatus } from '@/utils/surveyStatus';

import type { ActionResult } from '@/utils/action';
import type { QuestionnaireContent, QuestionnaireType } from '@/utils/questionnaire';
import type { SurveyAudience } from '@/utils/survey';


/** 編集画面で入力するアンケートの内容 */
export type SurveyInput = QuestionnaireContent & {
    type: QuestionnaireType;
    /** 締切（ISO 8601形式） */
    closesAt: string | null;
};

const settingsSchema = z.object({
    type: z.enum(QUESTIONNAIRE_TYPES),
    closesAt: z.iso.datetime().nullable(),
});

const NOT_FOUND = 'アンケートが見つかりません';


/**
 * アンケートを作成または更新する。
 *
 * 回答が1件でもある場合は、集計と回答が食い違わないよう、設問の変更を拒否する。
 *
 * @param groupId - グループID
 * @param eventId - イベントID
 * @param surveyId - アンケートID（新しく作成する場合は null）
 * @param input - アンケートの内容
 * @returns アンケートID
 */
export async function saveSurvey(
    groupId: string,
    eventId: string,
    surveyId: string | null,
    input: SurveyInput,
): Promise<ActionResult<{ surveyId: string }>> {
    await requireEventManager(groupId, eventId);
    const settings = settingsSchema.safeParse(input);
    if (!settings.success) return failure('種類または締切が正しくありません');
    const content = validateQuestionnaireContent(input);
    if (!content.ok) return content;

    const { type } = settings.data;
    const closesAt = settings.data.closesAt ? new Date(settings.data.closesAt) : null;
    const database = await getDatabase();

    if (surveyId === null) {
        const [created] = await database.insert(surveys)
            .values({ eventId, type, closesAt, data: { ...content.data, revision: 1 } })
            .returning({ id: surveys.id });
        return success({ surveyId: created.id });
    }

    return database.transaction(async (tx) => {
        const survey = await lockSurvey(tx, { eventId, surveyId, types: QUESTIONNAIRE_TYPES });
        const current = survey && parseQuestionnaire(survey.data);
        if (!survey || !current) return failure(NOT_FOUND);

        const isChanged = !isDeepStrictEqual(current.questions, content.data.questions);
        if (isChanged && (await tx.$count(surveyResponses, eq(surveyResponses.surveyId, survey.id))) > 0) {
            return failure('すでに回答が届いているため、設問は変更できません。ページを読み込み直してください');
        }
        await tx.update(surveys)
            .set({ type, closesAt, data: { ...content.data, revision: current.revision + (isChanged ? 1 : 0) } })
            .where(eq(surveys.id, survey.id));
        return success({ surveyId: survey.id });
    });
}


/**
 * アンケートの受付状況を変更する。
 *
 * @param groupId - グループID
 * @param eventId - イベントID
 * @param surveyId - アンケートID
 * @param operation - 行う操作（publish: 公開する、close: 受付を終了する、reopen: 受付を再開する）
 */
export async function changeSurveyStatus(
    groupId: string,
    eventId: string,
    surveyId: string,
    operation: 'publish' | 'close' | 'reopen',
): Promise<ActionResult> {
    await requireEventManager(groupId, eventId);
    const parsed = z.enum(['publish', 'close', 'reopen']).safeParse(operation);
    if (!parsed.success) return failure('操作が正しくありません');

    const database = await getDatabase();
    const result = await database.transaction(async (tx): Promise<ActionResult> => {
        const survey = await lockSurvey(tx, { eventId, surveyId, types: QUESTIONNAIRE_TYPES });
        if (!survey) return failure(NOT_FOUND);

        const now = new Date();
        const status = getSurveyStatus(survey, now);
        const expected = { publish: 'draft', close: 'open', reopen: 'closed' }[parsed.data];
        if (status !== expected) return failure('受付状況が変わっています。ページを読み込み直してください');
        if (parsed.data !== 'close' && survey.closesAt && survey.closesAt <= now) {
            return failure('締切を過ぎています。編集画面で締切を変更してください');
        }

        const update = {
            publish: { publishedAt: now },
            close: { closedAt: now },
            reopen: { closedAt: null },
        }[parsed.data];
        await tx.update(surveys).set(update).where(eq(surveys.id, survey.id));
        return success();
    });
    if (result.ok) refresh();
    return result;
}


/**
 * アンケートを、届いた回答とともに削除する。
 *
 * @param groupId - グループID
 * @param eventId - イベントID
 * @param surveyId - アンケートID
 */
export async function deleteSurvey(groupId: string, eventId: string, surveyId: string): Promise<ActionResult> {
    await requireEventManager(groupId, eventId);
    const database = await getDatabase();
    return database.transaction(async (tx) => {
        const survey = await lockSurvey(tx, { eventId, surveyId, types: QUESTIONNAIRE_TYPES });
        if (!survey) return failure(NOT_FOUND);
        await tx.delete(surveyResponses).where(eq(surveyResponses.surveyId, survey.id));
        await tx.delete(surveys).where(eq(surveys.id, survey.id));
        return success();
    });
}


/**
 * アンケートの案内メールを送信する。
 *
 * @param groupId - グループID
 * @param eventId - イベントID
 * @param surveyId - アンケートID
 * @param options - 送信対象と、本文に追記するメッセージ
 * @returns 送信件数・失敗した件数・失敗のうち不達の件数
 */
export async function sendSurveyInvitation(
    groupId: string,
    eventId: string,
    surveyId: string,
    options: { audience: SurveyAudience; unansweredOnly: boolean; message?: string },
): Promise<ActionResult<{ sent: number; failed: number; undeliverable: number }>> {
    await requireEventManager(groupId, eventId);
    const parsed = z.object({
        audience: z.enum(['all', 'attending']),
        unansweredOnly: z.boolean(),
        message: z.string().trim().max(2000).optional(),
    }).safeParse(options);
    if (!parsed.success) return failure('メッセージは2000文字以内で入力してください');
    const { audience, unansweredOnly, message } = parsed.data;

    const database = await getDatabase();
    const survey = await findSurvey(database, { eventId, surveyId, types: QUESTIONNAIRE_TYPES });
    const questionnaire = survey && parseQuestionnaire(survey.data);
    if (!survey || !questionnaire) return failure(NOT_FOUND);
    if (getSurveyStatus(survey) !== 'open') return failure('受付中のアンケートのみ、案内メールを送信できます');
    const [event] = await database.select({ name: events.name }).from(events).where(eq(events.id, eventId));

    const recipients = selectSurveyRecipients(await findSurveyRecipients(eventId, survey.id), audience, unansweredOnly);
    const redirectPath = buildSurveyPath({ groupId, eventId, surveyId: survey.id });
    const deadline = survey.closesAt
        && formatDateTime(survey.closesAt.toISOString(), undefined, { month: 'long', weekday: 'short' });

    const result = await sendSurveyMails(eventId, recipients, (recipient) => ({
        subject: `「${event.name}」アンケートのお願い: ${questionnaire.title}`,
        ...buildSurveyMail({
            userName: recipient.name,
            summary: `「${event.name}」のアンケートへのご回答をお願いします。`,
            title: questionnaire.title,
            description: questionnaire.description,
            deadline,
            message,
            note: `${NAMED_RESPONSE_NOTICE}このメールのボタンはあなた専用のため、ほかの人に転送しないでください。`,
            buttonLabel: 'アンケートに回答',
            url: buildAttendanceAuthUrl({
                origin: process.env.NEXT_PUBLIC_APP_URL!,
                token: recipient.secret,
                redirectPath,
            }),
        }),
    }));
    if (result.ok) refresh();
    return result;
}
