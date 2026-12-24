// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import { eq } from 'drizzle-orm';
import { notFound } from 'next/navigation';

import SurveyForm from './_components/surveyForm';
import { Page } from '@/components/page';
import RespondentRequired from '@/components/respondentRequired';
import { ButtonLink } from '@/components/ui/button';
import { eventGroups, events } from '@/db/schema';
import { getDatabase } from '@/lib/database';
import { buildSurveyPath } from '@/utils/attendance';
import { formatDateTime } from '@/utils/dateTime';
import { QUESTIONNAIRE_TYPES, parseQuestionnaire, parseQuestionnaireAnswers } from '@/utils/questionnaire';
import { findSurvey, findSurveyResponse, getSurveyRespondent } from '@/utils/survey';
import { getSurveyStatus } from '@/utils/surveyStatus';

export default async function SurveyResponsePage({ params }: {
    params: Promise<{ groupId: string; eventId: string; surveyId: string }>;
}) {
    const { groupId, eventId, surveyId } = await params;
    const database = await getDatabase();
    const [event] = await database
        .select({ name: events.name, groupId: events.groupId, groupName: eventGroups.name })
        .from(events)
        .innerJoin(eventGroups, eq(eventGroups.id, events.groupId))
        .where(eq(events.id, eventId));
    if (!event || event.groupId !== groupId) notFound();

    const eventPath = `/event/${groupId}/${eventId}`;
    const eventHeader = (
        <>
            <p className="text-sm text-muted-foreground">{event.groupName}</p>
            <p className="mt-1 font-bold wrap-anywhere">{event.name}</p>
        </>
    );

    // アンケートの内容は、イベントの参加者にのみ表示する
    const { respondent, authenticated } = await getSurveyRespondent(groupId, eventId);
    if (!respondent) {
        return (
            <Page width="2xl" className="space-y-6">
                <header>{eventHeader}</header>
                <RespondentRequired
                    authenticated={authenticated}
                    path={buildSurveyPath({ groupId, eventId, surveyId })}
                />
            </Page>
        );
    }

    const survey = await findSurvey(database, { eventId, surveyId, types: QUESTIONNAIRE_TYPES });
    const status = survey ? getSurveyStatus(survey) : 'draft';
    const questionnaire = survey && parseQuestionnaire(survey.data);
    if (!questionnaire || status === 'draft') notFound();
    const response = await findSurveyResponse(survey.id, respondent.userId);

    return (
        <Page width="2xl" className="space-y-6">
            <header>
                {eventHeader}
                <h1 className="mt-4 text-3xl leading-tight font-bold wrap-anywhere">{questionnaire.title}</h1>
                {survey.closesAt && (
                    <p className="mt-2 text-sm text-muted-foreground">
                        締切 {formatDateTime(survey.closesAt.toISOString())}
                    </p>
                )}
                {questionnaire.description && (
                    <p className="mt-4 leading-relaxed whitespace-pre-wrap wrap-anywhere">
                        {questionnaire.description}
                    </p>
                )}
            </header>
            <SurveyForm
                groupId={groupId}
                eventId={eventId}
                surveyId={survey.id}
                questionnaire={questionnaire}
                respondent={{ name: respondent.name, email: respondent.email }}
                initialAnswers={response && parseQuestionnaireAnswers(response.data)}
                respondedAt={response?.updatedAt.toISOString() ?? null}
                closed={status === 'closed'}
            />
            <ButtonLink href={eventPath}>イベントページへ</ButtonLink>
        </Page>
    );
}
