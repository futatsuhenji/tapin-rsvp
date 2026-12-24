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
                description="グループでも権限が割り当てられている場合は、より上位の権限が優先されます。"
            />
            <AdministratorManager groupId={groupId} eventId={eventId} administrators={administrators} />
        </Page>
    );
}
