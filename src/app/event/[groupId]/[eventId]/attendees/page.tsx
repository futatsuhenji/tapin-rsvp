// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import { and, asc, eq, inArray } from 'drizzle-orm';
import { notFound, redirect } from 'next/navigation';

import Breadcrumbs from '@/components/breadcrumbs';
import { attendances, eventGroups, events, users } from '@/db/schema';
import { getDatabase } from '@/lib/database';
import { getJwtFromCookieStore } from '@/utils/auth';
import { hasEventManagementPermission } from '@/utils/permission';
import { SHARED_ATTENDANCE_TYPES } from '@/utils/visitorListSharing';


export default async function SharedAttendeeListPage({
    params,
}: {
    params: Promise<{ groupId: string; eventId: string }>;
}) {
    const { groupId, eventId } = await params;

    const jwt = await getJwtFromCookieStore();
    if (!jwt) redirect('/login');

    const database = await getDatabase();
    const [event] = await database
        .select({ groupId: events.groupId, name: events.name, groupName: eventGroups.name, allowVisitorListSharing: events.allowVisitorListSharing })
        .from(events)
        .innerJoin(eventGroups, eq(eventGroups.id, events.groupId))
        .where(eq(events.id, eventId));
    if (!event || event.groupId !== groupId) notFound();

    // 参加者一覧（出席者の共有）は、共有が有効なイベントで、出席と回答した参加者（および管理者）のみが閲覧でき、
    // 出席者の氏名のみを表示する
    let reason: string | null = null;
    if (!event.allowVisitorListSharing) {
        reason = 'このイベントでは参加者一覧は共有されていません';
    } else {
        const [ownAttendance] = await database
            .select({ attendance: attendances.attendance })
            .from(attendances)
            .where(and(eq(attendances.eventId, eventId), eq(attendances.userId, jwt.user.id)));
        const isAttending = ownAttendance?.attendance
            ? SHARED_ATTENDANCE_TYPES.includes(ownAttendance.attendance)
            : false;
        if (!isAttending && !(await hasEventManagementPermission(jwt.user.id, eventId))) {
            reason = '出席と回答した方のみ参加者一覧を閲覧できます';
        }
    }

    const attendees = reason === null
        ? await database
            .select({ attendance: attendances.attendance, user: { name: users.name } })
            .from(attendances)
            .innerJoin(users, eq(users.id, attendances.userId))
            .where(and(eq(attendances.eventId, eventId), inArray(attendances.attendance, SHARED_ATTENDANCE_TYPES)))
            .orderBy(asc(users.name))
        : [];

    return (
        <div className="min-h-screen bg-gray-50">
            <div className="mx-auto max-w-3xl px-4 py-10 space-y-6">
                <Breadcrumbs
                    items={[
                        { label: 'マイページ', href: '/mypage' },
                        { label: event.groupName, href: `/event/${groupId}` },
                        { label: event.name, href: `/event/${groupId}/${eventId}` },
                        { label: '出席者の一覧' },
                    ]}
                />
                <header className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                    <div>
                        <p className="text-sm text-gray-500">出席者の一覧</p>
                        <h1 className="text-2xl font-semibold text-gray-900">{event.name}</h1>
                    </div>
                </header>

                {reason === null ? (
                    <section className="rounded-lg border border-gray-200 bg-white p-6 shadow-sm">
                        <p className="text-sm text-gray-600">出席と回答した方 {attendees.length} 名</p>
                        <ul className="mt-4 divide-y divide-gray-100">
                            {attendees.map((attendee, index) => (
                                <li
                                    key={`${attendee.user.name}-${index}`}
                                    className="flex items-center justify-between py-2"
                                >
                                    <span className="text-gray-900">{attendee.user.name}</span>
                                    {attendee.attendance === 'PRESENCE_PARTIALLY' && (
                                        <span
                                            className={[
                                                'rounded-full bg-amber-100 px-3 py-1',
                                                'text-xs font-semibold text-amber-800',
                                            ].join(' ')}
                                        >
                                            遅刻・早退
                                        </span>
                                    )}
                                </li>
                            ))}
                        </ul>
                    </section>
                ) : (
                    <p className="rounded-md border border-gray-200 bg-white px-4 py-3 text-sm text-gray-700">
                        {reason}
                    </p>
                )}
            </div>
        </div>
    );
}
