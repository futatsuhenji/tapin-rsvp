// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import type { QuestionType, QuestionnaireType } from '@/utils/questionnaire';
import type { SurveyStatus } from '@/utils/surveyStatus';

/** 事前・事後アンケートの表記 */
export const QUESTIONNAIRE_TYPE_LABELS: Record<QuestionnaireType, string> = {
    PRE_EVENT: '事前アンケート',
    POST_EVENT: '事後アンケート',
};

/** 設問の形式の表記 */
export const QUESTION_TYPE_LABELS: Record<QuestionType, string> = {
    single: '選択式（1つ選ぶ）',
    multiple: '複数選択',
    text: '自由記述',
};

/** 受付状況の表記 */
export const SURVEY_STATUS_LABELS: Record<SurveyStatus, string> = {
    draft: '下書き',
    open: '受付中',
    closed: '受付終了',
};

/** 記名式であることの案内（回答画面と案内メールに記載する） */
export const NAMED_RESPONSE_NOTICE = 'このアンケートは記名式です。主催者は、誰の回答かを確認できます。';
