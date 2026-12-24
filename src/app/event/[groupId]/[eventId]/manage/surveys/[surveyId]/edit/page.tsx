// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import SurveyEditor from '../../_components/surveyEditor';
import { getManagedSurvey } from '../../data';
import { Page, PageHeader } from '@/components/page';

export default async function SurveyEditPage({ params }: {
    params: Promise<{ groupId: string; eventId: string; surveyId: string }>;
}) {
    const { groupId, eventId, surveyId } = await params;
    const survey = await getManagedSurvey(groupId, eventId, surveyId);

    return (
        <Page width="3xl" className="space-y-6">
            <PageHeader title="アンケートを編集" />
            <SurveyEditor groupId={groupId} eventId={eventId} survey={survey} />
        </Page>
    );
}
