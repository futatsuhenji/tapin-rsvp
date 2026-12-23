// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import { ButtonLink } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { buildSurveyPath } from '@/utils/attendance';
import { formatDateTime } from '@/utils/dateTime';
import { QUESTIONNAIRE_TYPES, parseQuestionnaire } from '@/utils/questionnaire';
import { findOpenSurveys } from '@/utils/survey';

/** 参加者が回答できるアンケートの一覧（ない場合は何も表示しない） */
export default async function SurveySection({ groupId, eventId, userId }: {
    groupId: string;
    eventId: string;
    userId: string;
}) {
    const openSurveys = await findOpenSurveys(eventId, userId, QUESTIONNAIRE_TYPES);
    const items = openSurveys.flatMap(({ survey, hasResponded }) => {
        const questionnaire = parseQuestionnaire(survey.data);
        return questionnaire ? [{ survey, hasResponded, title: questionnaire.title }] : [];
    });
    if (items.length === 0) return null;

    return (
        <Card as="section">
            <h2 className="text-lg font-bold">アンケート</h2>
            <ul className="mt-2 divide-y">
                {items.map(({ survey, hasResponded, title }) => (
                    <li
                        key={survey.id}
                        className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 py-4 last:pb-0"
                    >
                        <div className="min-w-0">
                            <p className="font-bold wrap-anywhere">{title}</p>
                            <p className="mt-1 flex flex-wrap gap-x-4 text-sm text-muted-foreground">
                                <span>{hasResponded ? '回答済み' : '未回答'}</span>
                                {survey.closesAt && <span>締切 {formatDateTime(survey.closesAt.toISOString())}</span>}
                            </p>
                        </div>
                        <ButtonLink
                            href={buildSurveyPath({ groupId, eventId, surveyId: survey.id })}
                            variant={hasResponded ? 'secondary' : 'primary'}
                            size="sm"
                            className="shrink-0"
                        >
                            {hasResponded ? '回答を修正' : '回答する'}
                        </ButtonLink>
                    </li>
                ))}
            </ul>
        </Card>
    );
}
