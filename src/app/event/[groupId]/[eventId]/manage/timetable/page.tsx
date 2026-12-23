// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import TimetableManager from './_components/timetableManager';
import { getEditableTimetable } from './actions';
import { Page, PageHeader } from '@/components/page';

export default async function TimetablePage({ params }: { params: Promise<{ groupId: string; eventId: string }> }) {
    const { groupId, eventId } = await params;
    const { items, period } = await getEditableTimetable(groupId, eventId);

    return (
        <Page width="3xl" className="space-y-6">
            <PageHeader
                title="タイムテーブル"
            />
            <TimetableManager groupId={groupId} eventId={eventId} items={items} period={period} />
        </Page>
    );
}
