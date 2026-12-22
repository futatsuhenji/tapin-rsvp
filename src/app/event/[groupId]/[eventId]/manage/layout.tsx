// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import { eq } from 'drizzle-orm';

import ManageBreadcrumbs from './_components/manageBreadcrumbs';
import { eventGroups, events } from '@/db/schema';
import { getDatabase } from '@/lib/database';
import { getJwtFromCookieStore } from '@/utils/auth';
import { hasEventManagementPermission } from '@/utils/permission';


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

    return (
        <div className="min-h-screen bg-gray-50 text-gray-900">
            {names && names.groupId === groupId && (
                <div className="mx-auto max-w-6xl px-4 pt-4">
                    <ManageBreadcrumbs
                        groupId={groupId}
                        eventId={eventId}
                        groupName={names.groupName}
                        eventName={names.eventName}
                    />
                </div>
            )}
            {children}
        </div>
    );
}
