// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-FileCopyrightText: 2026 Yu Yokoyama <25w6105e@shinshu-u.ac.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import { Page, PageHeader } from '@/components/page';
import { ButtonLink } from '@/components/ui/button';
import { EmptyState, LinkList, LinkListItem } from '@/components/ui/card';

import { AdministratorRole } from '@/db/enums';
import { attendances, eventAdministrators, eventGroupAdministrators, eventGroups, events } from '@/db/schema';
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
    /** グループの設定を変更できるか（グループの「管理者」のみ） */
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
        eq(eventGroupAdministrators.role, AdministratorRole.ADMINISTRATOR),
    )));
    // 受付担当・閲覧者にも、イベントの一覧から管理画面を開けるようグループを表示する
    const hasGroupRole = exists(database.select().from(eventGroupAdministrators).where(and(
        eq(eventGroupAdministrators.groupId, eventGroups.id),
        eq(eventGroupAdministrators.userId, userId),
    )));
    const hasEventRole = exists(database.select().from(events)
        .innerJoin(eventAdministrators, eq(eventAdministrators.eventId, events.id))
        .where(and(eq(events.groupId, eventGroups.id), eq(eventAdministrators.userId, userId))));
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
        .where(or(eq(eventGroups.ownerId, userId), hasGroupRole, hasEventRole, isAttendee))
        .orderBy(desc(eventGroups.createdAt))
    // eslint-disable-next-line unicorn/no-await-expression-member
    ).map(({ isAdministrator: isGroupAdministrator, ...group }) => ({
        ...group,
        canManage: group.ownerId === userId || isGroupAdministrator,
    }));
    return (
        <Page width="4xl" className="space-y-6">
            <PageHeader
                title="参加しているグループ"
                actions={<ButtonLink href="/group/new" variant="primary">グループを作成</ButtonLink>}
            />

            {groups.length === 0 ? (
                <EmptyState title="参加しているグループはまだありません">
                    イベントに招待されると、ここに表示されます。自分でイベントを開く場合は、グループを作成してください。
                </EmptyState>
            ) : (
                <LinkList>
                    {groups.map((group) => (
                        <LinkListItem
                            key={group.id}
                            href={`/event/${group.id}`}
                            title={group.name}
                            description={group.description}
                            actions={group.canManage && (
                                <ButtonLink href={`/group/${group.id}/manage`} size="sm">グループの管理</ButtonLink>
                            )}
                        />
                    ))}
                </LinkList>
            )}
        </Page>
    );
}
