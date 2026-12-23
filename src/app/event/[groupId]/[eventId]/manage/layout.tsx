// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import { eq } from 'drizzle-orm';

import ManageHeader from '@/components/manageHeader';
import { eventGroups, events } from '@/db/schema';
import { getDatabase } from '@/lib/database';
import { getJwtFromCookieStore } from '@/utils/auth';
import { countUnreadMessages } from '@/utils/directMail';
import { hasEventManagementPermission } from '@/utils/permission';

import type { ManageTab } from '@/components/manageHeader';

const TABS: readonly ManageTab[] = [
    { path: '', label: '出欠状況' },
    { path: '/event', label: 'イベント情報' },
    { path: '/invitation', label: '招待メール' },
    { path: '/reminder', label: 'リマインド' },
    { path: '/mailsend', label: 'お知らせメール' },
    { path: '/messages', label: 'メッセージ' },
    { path: '/receptions', label: '当日受付' },
    { path: '/administrators', label: '管理者' },
];


export default async function ManageLayout({
    children,
    params,
}: {
    children: React.ReactNode;
    params: Promise<{ groupId: string; eventId: string }>;
}) {
    const { groupId, eventId } = await params;
    const jwt = await getJwtFromCookieStore();
    // 権限のない利用者にはイベント名などを表示しない（アクセス制御は各ページで行う）
    let names: { groupId: string; groupName: string; eventName: string } | undefined;
    if (jwt && await hasEventManagementPermission(jwt.user.id, eventId)) {
        const database = await getDatabase();
        [names] = await database
            .select({ groupId: events.groupId, groupName: eventGroups.name, eventName: events.name })
            .from(events)
            .innerJoin(eventGroups, eq(eventGroups.id, events.groupId))
            .where(eq(events.id, eventId));
    }
    const unreadMessages = names ? await countUnreadMessages(await getDatabase(), eventId) : 0;

    return (
        <>
            {names && names.groupId === groupId && (
                <ManageHeader
                    label="イベントの管理"
                    title={names.eventName}
                    basePath={`/event/${groupId}/${eventId}/manage`}
                    tabs={TABS.map((tab) => (tab.path === '/messages' ? { ...tab, unread: unreadMessages } : tab))}
                    breadcrumbs={[
                        { label: 'マイページ', href: '/mypage' },
                        { label: names.groupName, href: `/event/${groupId}` },
                    ]}
                    link={{ label: '参加者向けページを見る', href: `/event/${groupId}/${eventId}` }}
                />
            )}
            {children}
        </>
    );
}
