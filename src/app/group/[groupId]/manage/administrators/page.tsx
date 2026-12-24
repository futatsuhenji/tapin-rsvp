// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import { asc, eq } from 'drizzle-orm';
import { notFound } from 'next/navigation';

import AdministratorManager from '../_components/administratorManager';
import { requireGroupManager } from '../authorization';
import { Page, PageHeader } from '@/components/page';
import { AdministratorRole } from '@/db/enums';
import { eventGroupAdministrators, eventGroups } from '@/db/schema';
import { getDatabase } from '@/lib/database';

import type { Administrator } from '../actions';

export default async function GroupAdministratorsPage({ params }: { params: Promise<{ groupId: string }> }) {
    const { groupId } = await params;
    await requireGroupManager(groupId);
    const database = await getDatabase();
    const group = await database.query.eventGroups.findFirst({
        where: eq(eventGroups.id, groupId),
        columns: { id: true },
        with: { owner: { columns: { id: true, name: true, email: true } } },
    });
    if (!group) notFound();

    const administrators = await database.query.eventGroupAdministrators.findMany({
        where: eq(eventGroupAdministrators.groupId, groupId),
        orderBy: [asc(eventGroupAdministrators.createdAt)],
        columns: { createdAt: true, role: true },
        with: { user: { columns: { id: true, name: true, email: true } } },
    });
    const initialAdministrators: Administrator[] = [
        { ...group.owner, isOwner: true, role: AdministratorRole.ADMINISTRATOR, addedAt: null },
        ...administrators.map((admin) => ({
            id: admin.user.id,
            name: admin.user.name,
            email: admin.user.email,
            isOwner: false,
            role: admin.role,
            addedAt: admin.createdAt.toISOString(),
        })),
    ];

    return (
        <Page width="3xl" className="space-y-6">
            <PageHeader
                title="管理者"
                description="ここで割り当てた権限は、グループ内のすべてのイベントに適用されます。グループの設定とイベントの作成は「管理者」だけができます。"
            />
            <AdministratorManager groupId={groupId} initialAdministrators={initialAdministrators} />
        </Page>
    );
}
