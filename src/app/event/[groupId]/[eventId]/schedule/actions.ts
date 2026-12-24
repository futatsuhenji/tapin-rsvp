// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use server';

import { refresh } from 'next/cache';

import { failure } from '@/utils/action';
import { SCHEDULE_TYPES, buildScheduleResponse, parseSchedule } from '@/utils/schedule';
import { saveSurveyResponse } from '@/utils/survey';

import type { ActionResult } from '@/utils/action';
import type { ScheduleResponseInput } from '@/utils/schedule';


/**
 * 日程調整への回答を保存する。イベントに登録済みの参加者のみが、受付中に限り行える。
 *
 * @param groupId - グループID
 * @param eventId - イベントID
 * @param surveyId - 日程調整のID
 * @param input - 候補日ごとの回答とコメント
 * @returns 回答を保存した日時
 */
export async function submitScheduleResponse(
    groupId: string,
    eventId: string,
    surveyId: string,
    input: ScheduleResponseInput,
): Promise<ActionResult<{ updatedAt: string }>> {
    const result = await saveSurveyResponse({ groupId, eventId, surveyId, types: SCHEDULE_TYPES }, (survey) => {
        const schedule = parseSchedule(survey.data);
        return schedule ? buildScheduleResponse(schedule, input) : failure('日程調整が見つかりません');
    });
    // 保存できなかった場合も、変更された候補日や受付状況を画面に反映する（入力中の回答は残る）
    refresh();
    return result;
}
