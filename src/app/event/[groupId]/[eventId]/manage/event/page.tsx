// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import EventForm from './_components/eventForm';
import { getEditableEvent } from './actions';
import { Page, PageHeader } from '@/components/page';

export default async function EventEditPage({ params }: { params: Promise<{ groupId: string; eventId: string }> }) {
    const { groupId, eventId } = await params;
    const { event, invitationSent } = await getEditableEvent(groupId, eventId);

    return (
        <Page width="3xl" className="space-y-6">
            <PageHeader title="イベント情報" />
            <EventForm groupId={groupId} eventId={eventId} event={event} invitationSent={invitationSent} />
        </Page>
    );
}
