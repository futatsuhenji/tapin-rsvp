// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import { eq } from 'drizzle-orm';

import ManageHeader from '@/components/manageHeader';
import { AdministratorRole } from '@/db/enums';
import { eventGroups, events } from '@/db/schema';
import { getDatabase } from '@/lib/database';
import { getJwtFromCookieStore } from '@/utils/auth';
import { ATTENDANCE_VIEW_ROLES, RECEPTION_VIEW_ROLES } from '@/utils/administratorRole';
import { getEventRole } from '@/utils/permission';

import type { ManageTab } from '@/components/manageHeader';

type EventManageTab = ManageTab & {
    /** タブを表示する役割（省略した場合は「管理者」のみ）。アクセス制御は各ページで行う */
    roles?: readonly AdministratorRole[];
};

const TABS: readonly EventManageTab[] = [
    { path: '', label: '出欠状況', roles: ATTENDANCE_VIEW_ROLES },
    { path: '/event', label: 'イベント情報' },
    { path: '/schedule', label: '日程調整' },
    { path: '/timetable', label: 'タイムテーブル' },
    { path: '/invitation', label: '招待メール' },
    { path: '/reminder', label: 'リマインド' },
    { path: '/mailsend', label: 'お知らせメール' },
    { path: '/surveys', label: 'アンケート' },
    { path: '/receptions', label: '当日受付', roles: RECEPTION_VIEW_ROLES },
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
    const role = jwt ? await getEventRole(jwt.user.id, eventId) : null;
    if (role) {
        const database = await getDatabase();
        [names] = await database
            .select({ groupId: events.groupId, groupName: eventGroups.name, eventName: events.name })
            .from(events)
            .innerJoin(eventGroups, eq(eventGroups.id, events.groupId))
            .where(eq(events.id, eventId));
    }

    const tabs = TABS
        .filter(({ roles = [AdministratorRole.ADMINISTRATOR] }) => role && roles.includes(role))
        .map(({ path, label }) => ({ path, label }));

    return (
        <>
            {names && names.groupId === groupId && (
                <ManageHeader
                    label="イベントの管理"
                    title={names.eventName}
                    basePath={`/event/${groupId}/${eventId}/manage`}
                    tabs={tabs}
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
