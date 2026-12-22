// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import { forbidden } from 'next/navigation';

import Breadcrumbs from '@/components/breadcrumbs';
import { Page, PageHeader } from '@/components/page';
import { Card } from '@/components/ui/card';
import GroupCreateForm from './client';
import { eventGroups } from '@/db/schema';
import { getDatabase } from '@/lib/database';
import { getJwtFromCookieStore } from '@/utils/auth';

export const dynamic = 'force-dynamic';

export default async function GroupCreatePage() {
    async function createGroup(name: string, description?: string): Promise<string> {
        'use server';
        const jwt = await getJwtFromCookieStore();
        if (!jwt) forbidden();
        const database = await getDatabase();
        const [result] = await database.insert(eventGroups)
            .values({ ownerId: jwt.user.id, name, description })
            .returning({ id: eventGroups.id });
        return result.id;
    }
    const jwt = await getJwtFromCookieStore();
    const ownerId = jwt?.user.id ?? null;

    return (
        <Page width="3xl" className="space-y-6">
            <Breadcrumbs items={[{ label: 'マイページ', href: '/mypage' }, { label: 'グループを作成' }]} />
            <PageHeader label="グループ作成" title="新しいグループを作成" />

            <Card className="space-y-4">
                <p className="text-sm text-gray-700">
                    グループを作成すると、イベントの管理や招待、参加者の管理が行えます。
                </p>
                <GroupCreateForm ownerId={ownerId} onGroupCreate={createGroup} />
            </Card>
        </Page>
    );
}
