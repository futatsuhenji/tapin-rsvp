// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import EventCreateForm from '../../_components/eventCreateForm';
import { requireGroupManager } from '../../authorization';
import { Page, PageHeader } from '@/components/page';

export default async function EventCreatePage({ params }: { params: Promise<{ groupId: string }> }) {
    const { groupId } = await params;
    await requireGroupManager(groupId);

    return (
        <Page width="3xl" className="space-y-6">
            <PageHeader
                title="イベントを作成"
                description="名前だけで作成できます。日時や場所は、招待メールを送る前に設定してください。"
            />
            <EventCreateForm groupId={groupId} />
        </Page>
    );
}
