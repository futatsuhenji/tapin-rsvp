// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import SurveyMailForm from '../_components/surveyMailForm';
import SurveyOperations from '../_components/surveyOperations';
import SurveyResults from '../_components/surveyResults';
import SurveyStatusBadge from '../_components/surveyStatusBadge';
import { getSurveyResults } from '../data';
import { Page, PageHeader } from '@/components/page';
import RefreshButton from '@/components/refreshButton';
import { ButtonLink, buttonVariants } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { formatDateTime } from '@/utils/dateTime';
import { QUESTIONNAIRE_TYPE_LABELS } from '@/utils/questionnaireLabels';
import { findSurveyRecipients, selectSurveyRecipients } from '@/utils/survey';

export default async function SurveyManagePage({ params }: {
    params: Promise<{ groupId: string; eventId: string; surveyId: string }>;
}) {
    const { groupId, eventId, surveyId } = await params;
    const { survey, responses } = await getSurveyResults(groupId, eventId, surveyId);
    const { questionnaire, status } = survey;
    const basePath = `/event/${groupId}/${eventId}/manage/surveys`;

    const recipients = await findSurveyRecipients(eventId, survey.id);
    const countRecipients = (audience: 'all' | 'attending') => ({
        total: selectSurveyRecipients(recipients, audience, false).length,
        unanswered: selectSurveyRecipients(recipients, audience, true).length,
    });

    return (
        <Page width="3xl" className="space-y-6">
            <PageHeader
                title={questionnaire.title}
                description={(
                    <p className="flex flex-wrap items-center gap-x-4 gap-y-1">
                        <SurveyStatusBadge status={status} />
                        <span>{QUESTIONNAIRE_TYPE_LABELS[survey.type]}</span>
                        <span>締切 {formatDateTime(survey.closesAt, 'なし')}</span>
                    </p>
                )}
                actions={<ButtonLink href={`${basePath}/${survey.id}/edit`} size="sm">編集</ButtonLink>}
            />
            <SurveyOperations
                groupId={groupId}
                eventId={eventId}
                surveyId={survey.id}
                status={status}
                responseCount={survey.responseCount}
            />
            {status === 'open' && (
                <SurveyMailForm
                    groupId={groupId}
                    eventId={eventId}
                    surveyId={survey.id}
                    counts={{ all: countRecipients('all'), attending: countRecipients('attending') }}
                />
            )}
            <Card as="section">
                <CardHeader title={`回答 ${responses.length} 件`} description={`参加者 ${recipients.length} 名`}>
                    <div className="flex flex-wrap gap-2">
                        <RefreshButton size="sm">最新の回答に更新</RefreshButton>
                        {responses.length > 0 && (
                            <a
                                className={cn(buttonVariants({ variant: 'secondary', size: 'sm' }))}
                                href={`/api/events/${groupId}/${eventId}/manage/surveys/${survey.id}/export`}
                            >
                                CSVで書き出す
                            </a>
                        )}
                    </div>
                </CardHeader>
                <SurveyResults questions={questionnaire.questions} responses={responses} />
            </Card>
        </Page>
    );
}
