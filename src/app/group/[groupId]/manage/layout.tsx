// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import { eq } from 'drizzle-orm';

import ManageHeader from '@/components/manageHeader';
import { eventGroups } from '@/db/schema';
import { getDatabase } from '@/lib/database';
import { getJwtFromCookieStore } from '@/utils/auth';
import { hasEventGroupManagementPermission } from '@/utils/permission';

import type { ManageTab } from '@/components/manageHeader';

const TABS: readonly ManageTab[] = [
    { path: '', label: 'グループ情報' },
    { path: '/events/new', label: 'イベントを作成' },
    { path: '/participants', label: '参加者' },
    { path: '/administrators', label: '管理者' },
];

export default async function GroupManageLayout({
    children,
    params,
}: {
    children: React.ReactNode;
    params: Promise<{ groupId: string }>;
}) {
    const { groupId } = await params;
    const jwt = await getJwtFromCookieStore();
    // 権限のない利用者にはグループ名を表示しない（アクセス制御は各ページで行う）
    let group: { name: string } | undefined;
    if (jwt && await hasEventGroupManagementPermission(jwt.user.id, groupId)) {
        const database = await getDatabase();
        [group] = await database.select({ name: eventGroups.name }).from(eventGroups).where(eq(eventGroups.id, groupId));
    }

    return (
        <>
            {group && (
                <ManageHeader
                    label="グループの管理"
                    title={group.name}
                    basePath={`/group/${groupId}/manage`}
                    tabs={TABS}
                    breadcrumbs={[
                        { label: 'マイページ', href: '/mypage' },
                        { label: group.name, href: `/event/${groupId}` },
                    ]}
                    link={{ label: 'イベントの一覧を見る', href: `/event/${groupId}` }}
                />
            )}
            {children}
        </>
    );
}
