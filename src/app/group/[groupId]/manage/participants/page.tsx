// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import ParticipantTable from '../_components/participantTable';
import { requireGroupManager } from '../authorization';
import { Page, PageHeader } from '@/components/page';
import { Card } from '@/components/ui/card';
import { getDatabase } from '@/lib/database';
import { getGroupParticipants } from '@/utils/groupParticipants';

export default async function GroupParticipantsPage({ params }: { params: Promise<{ groupId: string }> }) {
    const { groupId } = await params;
    await requireGroupManager(groupId);
    const participants = await getGroupParticipants(await getDatabase(), groupId);

    return (
        <Page width="3xl" className="space-y-6">
            <PageHeader
                title={`参加者（${participants.length} 名）`}
                description="新しく作成するイベントに、自動で追加されます。"
            />
            <Card as="section">
                <ParticipantTable groupId={groupId} participants={participants} />
            </Card>
        </Page>
    );
}
