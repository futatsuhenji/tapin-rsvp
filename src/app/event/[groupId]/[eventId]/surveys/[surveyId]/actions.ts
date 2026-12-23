// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use server';

import { refresh } from 'next/cache';

import { failure } from '@/utils/action';
import { QUESTIONNAIRE_TYPES, buildQuestionnaireResponse, parseQuestionnaire } from '@/utils/questionnaire';
import { saveSurveyResponse } from '@/utils/survey';

import type { ActionResult } from '@/utils/action';
import type { QuestionnaireAnswers } from '@/utils/questionnaire';


/**
 * アンケートの回答を保存する。イベントに登録済みの参加者のみが、受付中に限り行える。
 *
 * @param groupId - グループID
 * @param eventId - イベントID
 * @param surveyId - アンケートID
 * @param input - 回答と、回答画面に表示していた設問の `revision`
 * @returns 回答を保存した日時
 */
export async function submitSurveyResponse(
    groupId: string,
    eventId: string,
    surveyId: string,
    input: { revision: number; answers: QuestionnaireAnswers },
): Promise<ActionResult<{ updatedAt: string }>> {
    const result = await saveSurveyResponse({ groupId, eventId, surveyId, types: QUESTIONNAIRE_TYPES }, (survey) => {
        const questionnaire = parseQuestionnaire(survey.data);
        return questionnaire ? buildQuestionnaireResponse(questionnaire, input) : failure('アンケートが見つかりません');
    });
    if (result.ok) refresh();
    return result;
}
