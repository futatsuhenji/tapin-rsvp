// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import { and, asc, eq, exists, or } from 'drizzle-orm';

import Breadcrumbs from '@/components/breadcrumbs';
import { Page, PageHeader } from '@/components/page';
import { ButtonLink } from '@/components/ui/button';
import { EmptyCard, ListItemCard } from '@/components/ui/card';
import { attendances, eventAdministrators, eventGroupAdministrators, eventGroups, events } from '@/db/schema';
import { getDatabase } from '@/lib/database';
import { getJwtFromCookieStore } from '@/utils/auth';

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

function formatDateRange(startsAt: string | null, endsAt: string | null): string {
    if (!startsAt && !endsAt) return '未定';
    // eslint-disable-next-line unicorn/consistent-function-scoping
    const format = (value: string) =>
        new Intl.DateTimeFormat('ja-JP', {
            month: 'short',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
        }).format(new Date(value));
    if (startsAt && endsAt) return `${format(startsAt)} 〜 ${format(endsAt)}`;
    if (startsAt) return `${format(startsAt)} 開始`;
    return `${format(endsAt!)} 終了`; // endsAtのみ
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
        <Page width="6xl" className="space-y-6">
            <Breadcrumbs items={[{ label: 'マイページ', href: '/mypage' }, { label: group.name }]} />
            <PageHeader
                label="イベント一覧"
                title={group.name}
                actions={(isGroupOwner || isGroupAdmin) && (
                    <ButtonLink href={`/group/${groupId}/manage`} size="sm">グループ管理へ</ButtonLink>
                )}
            />

            {eventList.length === 0 ? (
                <EmptyCard>イベントがありません</EmptyCard>
            ) : (
                <div className="grid gap-4 md:grid-cols-2">
                    {eventList.map((event) => (
                        <ListItemCard
                            key={event.id}
                            title={event.name}
                            description={event.description}
                            actions={(
                                <>
                                    <ButtonLink href={`/event/${groupId}/${event.id}`} size="sm">詳細へ</ButtonLink>
                                    {event.canManage && (
                                        <ButtonLink
                                            href={`/event/${groupId}/${event.id}/manage`}
                                            variant="primary"
                                            size="sm"
                                        >
                                            管理ダッシュボード
                                        </ButtonLink>
                                    )}
                                </>
                            )}
                        >
                            <div className="text-sm text-gray-600">
                                <p>日時: {formatDateRange(event.startsAt, event.endsAt)}</p>
                                <p>場所: {event.place || '未設定'}</p>
                                {event.registrationEndsAt && (
                                    <p>回答期限: {formatDateRange(event.registrationEndsAt, null)}</p>
                                )}
                            </div>
                        </ListItemCard>
                    ))}
                </div>
            )}
        </Page>
    );
}
