// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import SurveyEditor from '../_components/surveyEditor';
import { Page, PageHeader } from '@/components/page';
import { requireEventManager } from '@/utils/action';

export default async function SurveyCreatePage({ params }: { params: Promise<{ groupId: string; eventId: string }> }) {
    const { groupId, eventId } = await params;
    await requireEventManager(groupId, eventId);

    return (
        <Page width="3xl" className="space-y-6">
            <PageHeader title="アンケートを作成" />
            <SurveyEditor groupId={groupId} eventId={eventId} survey={null} />
        </Page>
    );
}
