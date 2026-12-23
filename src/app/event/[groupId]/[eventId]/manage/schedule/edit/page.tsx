// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import ScheduleEditor from '../_components/scheduleEditor';
import { getManagedSchedule, getScheduleResponses } from '../data';
import { Page, PageHeader } from '@/components/page';
import { ButtonLink } from '@/components/ui/button';
import { Alert } from '@/components/ui/message';
import { getDatabase } from '@/lib/database';

export default async function ScheduleEditPage({ params }: { params: Promise<{ groupId: string; eventId: string }> }) {
    const { groupId, eventId } = await params;
    const managed = await getManagedSchedule(groupId, eventId);

    if (managed?.status === 'decided') {
        return (
            <Page width="3xl" className="space-y-6">
                <PageHeader title="日程調整を編集" />
                <Alert tone="warn">日程が確定しているため、編集できません。編集するときは、先に確定を取り消してください。</Alert>
                <ButtonLink href={`/event/${groupId}/${eventId}/manage/schedule`}>日程調整へ戻る</ButtonLink>
            </Page>
        );
    }

    const responses = managed ? await getScheduleResponses(await getDatabase(), managed.id) : new Map();
    const answerSets = [...responses.values()].map(({ answers }) => answers);

    return (
        <Page width="3xl" className="space-y-6">
            <PageHeader title={managed ? '日程調整を編集' : '日程調整を作成'} />
            <ScheduleEditor
                groupId={groupId}
                eventId={eventId}
                schedule={managed && {
                    id: managed.id,
                    description: managed.schedule.description,
                    closesAt: managed.closesAt,
                    revision: managed.schedule.revision,
                    candidates: managed.schedule.candidates.map((candidate) => ({
                        ...candidate,
                        answerCount: answerSets.filter((answers) => candidate.id in answers).length,
                    })),
                }}
            />
        </Page>
    );
}
