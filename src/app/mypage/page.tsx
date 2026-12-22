// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-FileCopyrightText: 2026 Yu Yokoyama <25w6105e@shinshu-u.ac.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import LogoutButton from '@/components/logoutButton';
import { Page, PageHeader } from '@/components/page';
import { ButtonLink } from '@/components/ui/button';
import { EmptyCard, ListItemCard } from '@/components/ui/card';

import { attendances, eventGroupAdministrators, eventGroups, events } from '@/db/schema';
import { getDatabase } from '@/lib/database';
import { getJwtFromCookieStore } from '@/utils/auth';
import { and, desc, eq, exists, or } from 'drizzle-orm';
import { forbidden } from 'next/navigation';

export const dynamic = 'force-dynamic';

type GroupItem = {
    id: string;
    name: string;
    description: string | null;
    ownerId: string;
    canManage: boolean;
};

export default async function MyPage() {
    const database = await getDatabase();
    const jwt = await getJwtFromCookieStore();
    if (!jwt) {
        forbidden();
    }
    const userId = jwt.user.id;
    const isAdministrator = exists(database.select().from(eventGroupAdministrators).where(and(
        eq(eventGroupAdministrators.groupId, eventGroups.id),
        eq(eventGroupAdministrators.userId, userId),
    )));
    const isAttendee = exists(database.select().from(events)
        .innerJoin(attendances, eq(attendances.eventId, events.id))
        .where(and(eq(events.groupId, eventGroups.id), eq(attendances.userId, userId))));
    const groups: GroupItem[] = (await database
        .select({
            id: eventGroups.id,
            name: eventGroups.name,
            description: eventGroups.description,
            ownerId: eventGroups.ownerId,
            isAdministrator: isAdministrator.mapWith(Boolean),
        })
        .from(eventGroups)
        .where(or(eq(eventGroups.ownerId, userId), isAdministrator, isAttendee))
        .orderBy(desc(eventGroups.createdAt))
    // eslint-disable-next-line unicorn/no-await-expression-member
    ).map(({ isAdministrator: isGroupAdministrator, ...group }) => ({
        ...group,
        canManage: group.ownerId === userId || isGroupAdministrator,
    }));
    return (
        <Page width="5xl" className="space-y-6">
            <PageHeader
                label="マイページ"
                title="参加したグループ"
                actions={(
                    <>
                        <LogoutButton />
                        <ButtonLink href="/settings">設定</ButtonLink>
                        <ButtonLink href="/group/new" variant="primary">グループを作成</ButtonLink>
                    </>
                )}
            />

            {groups.length === 0 ? (
                <EmptyCard>参加済みのグループがありません</EmptyCard>
            ) : (
                <div className="grid gap-4 md:grid-cols-2">
                    {groups.map((group) => (
                        <ListItemCard
                            key={group.id}
                            title={group.name}
                            description={group.description}
                            actions={(
                                <>
                                    <ButtonLink href={`/event/${group.id}`} size="sm">イベント一覧</ButtonLink>
                                    {group.canManage && (
                                        <ButtonLink href={`/group/${group.id}/manage`} variant="primary" size="sm">
                                            グループ管理
                                        </ButtonLink>
                                    )}
                                </>
                            )}
                        />
                    ))}
                </div>
            )}
        </Page>
    );
}
