// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import SurveyStatusBadge from './_components/surveyStatusBadge';
import { getManagedSurveys } from './data';
import { Page, PageHeader } from '@/components/page';
import { ButtonLink } from '@/components/ui/button';
import { EmptyState, LinkList, LinkListItem } from '@/components/ui/card';
import { formatDateTime } from '@/utils/dateTime';
import { QUESTIONNAIRE_TYPE_LABELS } from '@/utils/questionnaireLabels';

export default async function SurveyListPage({ params }: { params: Promise<{ groupId: string; eventId: string }> }) {
    const { groupId, eventId } = await params;
    const surveys = await getManagedSurveys(groupId, eventId);
    const basePath = `/event/${groupId}/${eventId}/manage/surveys`;

    return (
        <Page width="3xl" className="space-y-6">
            <PageHeader
                title="アンケート"
                actions={<ButtonLink href={`${basePath}/new`} variant="primary">アンケートを作成</ButtonLink>}
            />
            {surveys.length === 0 ? (
                <EmptyState title="アンケートはまだありません" />
            ) : (
                <LinkList>
                    {surveys.map((survey) => (
                        <LinkListItem
                            key={survey.id}
                            href={`${basePath}/${survey.id}`}
                            title={survey.questionnaire.title}
                            actions={<SurveyStatusBadge status={survey.status} />}
                        >
                            <p className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
                                <span>{QUESTIONNAIRE_TYPE_LABELS[survey.type]}</span>
                                <span>回答 {survey.responseCount} 件</span>
                                {survey.closesAt && <span>締切 {formatDateTime(survey.closesAt)}</span>}
                            </p>
                        </LinkListItem>
                    ))}
                </LinkList>
            )}
        </Page>
    );
}
