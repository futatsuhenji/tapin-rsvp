// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import AdministratorManager from './_components/administratorManager';
import { getAdministrators } from './actions';
import { Page, PageHeader } from '@/components/page';

export default async function AdministratorsPage({ params }: { params: Promise<{ groupId: string; eventId: string }> }) {
    const { groupId, eventId } = await params;
    const administrators = await getAdministrators(groupId, eventId);

    return (
        <Page width="3xl" className="space-y-6">
            <PageHeader
                title="管理者"
                description="管理者は、参加者の管理やメールの送信、当日の受付など、このイベントの管理画面をすべて利用できます。"
            />
            <AdministratorManager groupId={groupId} eventId={eventId} administrators={administrators} />
        </Page>
    );
}
