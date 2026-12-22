// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import ReminderForm from './_components/reminderForm';
import { getReminderStatus } from './actions';
import { Page, PageHeader } from '@/components/page';

export default async function ReminderPage({ params }: { params: Promise<{ groupId: string; eventId: string }> }) {
    const { groupId, eventId } = await params;
    const status = await getReminderStatus(groupId, eventId);

    return (
        <Page width="3xl" className="space-y-6">
            <PageHeader
                title="未回答者へのリマインド"
                description="招待メールを送信済みで、まだ回答していない参加者にメールを送ります。メールには、イベントの情報と出席・欠席の回答ボタンが入ります。"
            />
            <ReminderForm groupId={groupId} eventId={eventId} status={status} />
        </Page>
    );
}
