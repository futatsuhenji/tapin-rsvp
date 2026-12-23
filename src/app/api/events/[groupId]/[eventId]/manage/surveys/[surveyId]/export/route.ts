// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import { getSurveyResults } from '@/app/event/[groupId]/[eventId]/manage/surveys/data';
import { buildContentDisposition, buildCsv } from '@/utils/csv';
import { formatDateTime } from '@/utils/dateTime';
import { describeAnswer } from '@/utils/questionnaire';

import type { NextRequest } from 'next/server';


// ファイルのダウンロードとして開かれるため、Server ActionではなくRoute Handlerとして提供する。
export async function GET(
    _request: NextRequest,
    { params }: { params: Promise<{ groupId: string; eventId: string; surveyId: string }> },
) {
    const { groupId, eventId, surveyId } = await params;
    // イベントの管理権限は getSurveyResults で確認する
    const { survey: { questionnaire }, responses } = await getSurveyResults(groupId, eventId, surveyId);

    const csv = buildCsv([
        ['名前', 'メールアドレス', '回答日時', ...questionnaire.questions.map(({ label }) => label)],
        ...responses.map(({ name, email, updatedAt, answers }) => [
            name,
            email,
            formatDateTime(updatedAt.toISOString(), undefined, { month: '2-digit', day: '2-digit' }),
            // 複数選択の回答は、選択肢に含まれうる記号ではなく改行で区切る
            ...questionnaire.questions.map((question) => describeAnswer(question, answers).join('\n')),
        ]),
    ]);

    return new Response(csv, {
        status: 200,
        headers: {
            'Content-Type': 'text/csv; charset=utf-8',
            'Content-Disposition': buildContentDisposition(`${questionnaire.title}_回答一覧.csv`, 'survey.csv'),
            'Cache-Control': 'no-store',
        },
    });
}
