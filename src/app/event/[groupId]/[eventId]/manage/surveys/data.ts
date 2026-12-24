// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import 'server-only';

import { and, asc, count, desc, eq, inArray } from 'drizzle-orm';
import { notFound } from 'next/navigation';

import { surveyResponses, surveys, users } from '@/db/schema';
import { getDatabase } from '@/lib/database';
import { requireEventManager } from '@/utils/action';
import { QUESTIONNAIRE_TYPES, parseQuestionnaire, parseQuestionnaireAnswers } from '@/utils/questionnaire';
import { findSurvey } from '@/utils/survey';
import { getSurveyStatus } from '@/utils/surveyStatus';

import type { Questionnaire, QuestionnaireAnswers, QuestionnaireType } from '@/utils/questionnaire';
import type { SurveyRow } from '@/utils/survey';
import type { SurveyStatus } from '@/utils/surveyStatus';


/** 管理画面に表示するアンケート */
export type ManagedSurvey = {
    id: string;
    type: QuestionnaireType;
    status: SurveyStatus;
    closesAt: string | null;
    questionnaire: Questionnaire;
    responseCount: number;
};

/** 記名の回答 */
export type NamedResponse = {
    userId: string;
    name: string;
    email: string;
    updatedAt: Date;
    answers: QuestionnaireAnswers;
};


function toManagedSurvey(row: SurveyRow, responseCount: number): ManagedSurvey | null {
    const questionnaire = parseQuestionnaire(row.data);
    if (!questionnaire) return null;
    return {
        id: row.id,
        type: row.type as QuestionnaireType, // 取得時に種別を絞り込んでいる
        status: getSurveyStatus(row),
        closesAt: row.closesAt?.toISOString() ?? null,
        questionnaire,
        responseCount,
    };
}


/**
 * イベントの事前・事後アンケートの一覧を取得する。
 *
 * @param groupId - グループID
 * @param eventId - イベントID
 * @returns アンケートの一覧（新しい順）
 */
export async function getManagedSurveys(groupId: string, eventId: string): Promise<ManagedSurvey[]> {
    await requireEventManager(groupId, eventId);
    const database = await getDatabase();
    const rows = await database
        .select({ survey: surveys, responseCount: count(surveyResponses.userId) })
        .from(surveys)
        .leftJoin(surveyResponses, eq(surveyResponses.surveyId, surveys.id))
        .where(and(eq(surveys.eventId, eventId), inArray(surveys.type, [...QUESTIONNAIRE_TYPES])))
        .groupBy(surveys.id)
        .orderBy(desc(surveys.createdAt));
    return rows
        .map(({ survey, responseCount }) => toManagedSurvey(survey, responseCount))
        .filter((survey) => survey !== null);
}


/**
 * イベントの事前・事後アンケートを取得する。存在しない場合は404とする。
 *
 * @param groupId - グループID
 * @param eventId - イベントID
 * @param surveyId - アンケートID
 * @returns アンケート
 */
export async function getManagedSurvey(groupId: string, eventId: string, surveyId: string): Promise<ManagedSurvey> {
    await requireEventManager(groupId, eventId);
    const database = await getDatabase();
    const row = await findSurvey(database, { eventId, surveyId, types: QUESTIONNAIRE_TYPES });
    const responseCount = row ? await database.$count(surveyResponses, eq(surveyResponses.surveyId, row.id)) : 0;
    const survey = row && toManagedSurvey(row, responseCount);
    if (!survey) notFound();
    return survey;
}


/**
 * アンケートと、回答者の名前を含むすべての回答を取得する。
 *
 * @param groupId - グループID
 * @param eventId - イベントID
 * @param surveyId - アンケートID
 * @returns アンケートと回答（回答した順）
 */
export async function getSurveyResults(
    groupId: string,
    eventId: string,
    surveyId: string,
): Promise<{ survey: ManagedSurvey; responses: NamedResponse[] }> {
    const survey = await getManagedSurvey(groupId, eventId, surveyId);
    const database = await getDatabase();
    const rows = await database
        .select({
            userId: users.id,
            name: users.name,
            email: users.email,
            updatedAt: surveyResponses.updatedAt,
            data: surveyResponses.data,
        })
        .from(surveyResponses)
        .innerJoin(users, eq(users.id, surveyResponses.userId))
        .where(eq(surveyResponses.surveyId, survey.id))
        .orderBy(asc(surveyResponses.createdAt), asc(users.id));
    const responses = rows.flatMap(({ data, ...respondent }) => {
        const answers = parseQuestionnaireAnswers(data);
        return answers ? [{ ...respondent, answers }] : [];
    });
    return { survey, responses };
}
