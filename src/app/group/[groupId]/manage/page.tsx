// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import { eq } from 'drizzle-orm';
import { notFound } from 'next/navigation';

import GroupForm from './_components/groupForm';
import { requireGroupManager } from './authorization';
import { Page, PageHeader } from '@/components/page';
import { eventGroups } from '@/db/schema';
import { getDatabase } from '@/lib/database';

export default async function GroupInformationPage({ params }: { params: Promise<{ groupId: string }> }) {
    const { groupId } = await params;
    await requireGroupManager(groupId);
    const database = await getDatabase();
    const [group] = await database
        .select({ name: eventGroups.name, description: eventGroups.description })
        .from(eventGroups)
        .where(eq(eventGroups.id, groupId));
    if (!group) notFound();

    return (
        <Page width="3xl" className="space-y-6">
            <PageHeader title="グループ情報" />
            <GroupForm groupId={groupId} initialName={group.name} initialDescription={group.description ?? ''} />
        </Page>
    );
}
