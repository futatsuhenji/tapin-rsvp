// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import ReminderForm from './_components/reminderForm';
import ReminderScheduleManager from './_components/reminderScheduleManager';
import { getReminderSchedules, getReminderStatus } from './actions';
import { Page, PageHeader } from '@/components/page';

export default async function ReminderPage({ params }: { params: Promise<{ groupId: string; eventId: string }> }) {
    const { groupId, eventId } = await params;
    const [status, schedules] = await Promise.all([
        getReminderStatus(groupId, eventId),
        getReminderSchedules(groupId, eventId),
    ]);

    return (
        <Page width="3xl" className="space-y-6">
            <PageHeader
                title="未回答者へのリマインド"
            />
            <ReminderScheduleManager
                groupId={groupId}
                eventId={eventId}
                registrationEndsAt={status.registrationEndsAt}
                schedules={schedules}
            />
            <ReminderForm groupId={groupId} eventId={eventId} status={status} />
        </Page>
    );
}
