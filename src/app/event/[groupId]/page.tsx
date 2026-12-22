// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import { and, asc, eq, exists, or } from 'drizzle-orm';

import Breadcrumbs from '@/components/breadcrumbs';
import { Page, PageHeader } from '@/components/page';
import { ButtonLink } from '@/components/ui/button';
import { EmptyState, LinkList, LinkListItem } from '@/components/ui/card';
import { attendances, eventAdministrators, eventGroupAdministrators, eventGroups, events } from '@/db/schema';
import { getDatabase } from '@/lib/database';
import { getJwtFromCookieStore } from '@/utils/auth';
import { TIME_ZONE } from '@/utils/dateTime';

import type { JSX } from 'react';
import { notFound } from 'next/navigation';

type EventListItem = {
    id: string;
    name: string;
    description: string | null;
    place: string | null;
    startsAt: string | null;
    endsAt: string | null;
    registrationEndsAt: string | null;
    canManage: boolean;
};

const dateTimeFormat = new Intl.DateTimeFormat('ja-JP', {
    timeZone: TIME_ZONE,
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
});

function formatShortDateTime(value: string): string {
    return dateTimeFormat.format(new Date(value));
}

function formatDateRange(startsAt: string | null, endsAt: string | null): string {
    if (startsAt && endsAt) return `${formatShortDateTime(startsAt)} 〜 ${formatShortDateTime(endsAt)}`;
    if (startsAt) return `${formatShortDateTime(startsAt)} 開始`;
    if (endsAt) return `${formatShortDateTime(endsAt)} 終了`;
    return '日時未定';
}

export default async function EventListPage({ params }: { params: Promise<{ groupId: string }> }): Promise<JSX.Element> {
    const { groupId } = await params;

    const database = await getDatabase();
    const jwt = await getJwtFromCookieStore();

    if (!jwt) notFound();
    const userId = jwt.user.id;

    // グループオーナー / 管理者確認
    const [group] = await database.select({ name: eventGroups.name, ownerId: eventGroups.ownerId }).from(eventGroups).where(eq(eventGroups.id, groupId));

    if (!group) notFound();

    const isGroupOwner = group.ownerId === userId;
    const [isGroupAdmin] = await database
        .select({ userId: eventGroupAdministrators.userId })
        .from(eventGroupAdministrators)
        .where(and(eq(eventGroupAdministrators.groupId, groupId), eq(eventGroupAdministrators.userId, userId)));

    const canManageGroup = isGroupOwner || Boolean(isGroupAdmin);

    const isEventAdmin = exists(database.select().from(eventAdministrators).where(and(
        eq(eventAdministrators.eventId, events.id),
        eq(eventAdministrators.userId, userId),
    )));
    const isAttendee = exists(database.select().from(attendances).where(and(
        eq(attendances.eventId, events.id),
        eq(attendances.userId, userId),
    )));

    const eventList: EventListItem[] = (await database
        .select({
            id: events.id,
            name: events.name,
            description: events.description,
            place: events.place,
            startsAt: events.startsAt,
            endsAt: events.endsAt,
            registrationEndsAt: events.registrationEndsAt,
            ownerId: events.ownerId,
            isEventAdmin: isEventAdmin.mapWith(Boolean),
        })
        .from(events)
        .where(and(
            eq(events.groupId, groupId),
            // グループオーナー or グループ管理者は全件
            isGroupOwner || isGroupAdmin ? undefined : or(eq(events.ownerId, userId), isEventAdmin, isAttendee),
        ))
        .orderBy(asc(events.startsAt))
    // eslint-disable-next-line unicorn/no-await-expression-member
    ).map(({ isEventAdmin: isAdministrator, ...event }) => {
        const canManage = event.ownerId === userId || isAdministrator || !!isGroupAdmin;
        return {
            ...event,
            canManage,
        } as unknown as { id: string; name: string; description: string | null; place: string | null; startsAt: string | null; endsAt: string | null; registrationEndsAt: string | null; ownerId: string; canManage: boolean };
    });

    return (
        <Page width="4xl" className="space-y-6">
            <Breadcrumbs items={[{ label: 'マイページ', href: '/mypage' }, { label: group.name }]} />
            <PageHeader
                title={group.name}
                description="イベントの一覧"
                actions={canManageGroup && (
                    <>
                        <ButtonLink href={`/group/${groupId}/manage`}>グループの管理</ButtonLink>
                        <ButtonLink href={`/group/${groupId}/manage/events/new`} variant="primary">イベントを作成</ButtonLink>
                    </>
                )}
            />

            {eventList.length === 0 ? (
                <EmptyState title="イベントがまだありません">
                    {canManageGroup
                        ? '「イベントを作成」から、最初のイベントを登録してください。'
                        : '招待されたイベントがここに表示されます。'}
                </EmptyState>
            ) : (
                <LinkList>
                    {eventList.map((event) => (
                        <LinkListItem
                            key={event.id}
                            href={`/event/${groupId}/${event.id}`}
                            title={event.name}
                            description={event.description}
                            actions={event.canManage && (
                                <ButtonLink href={`/event/${groupId}/${event.id}/manage`} size="sm">管理</ButtonLink>
                            )}
                        >
                            <p className="mt-1 text-sm">
                                {formatDateRange(event.startsAt, event.endsAt)}
                                {event.place && ` ／ ${event.place}`}
                            </p>
                            {event.registrationEndsAt && (
                                <p className="text-sm text-muted-foreground">
                                    回答期限 {formatShortDateTime(event.registrationEndsAt)}
                                </p>
                            )}
                        </LinkListItem>
                    ))}
                </LinkList>
            )}
        </Page>
    );
}
