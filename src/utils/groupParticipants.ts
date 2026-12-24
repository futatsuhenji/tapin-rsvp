// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import 'server-only';

import { and, desc, eq, gt, isNotNull, isNull, or } from 'drizzle-orm';

import {
    attendances,
    eventGroupAdministrators,
    eventGroupParticipantExclusions,
    eventGroups,
    events,
    users,
} from '@/db/schema';

import type { ParticipantDetail } from '@/db/schema';
import type { DatabaseOrTransaction } from '@/lib/database';


/** グループの参加者（新しいイベントに自動で追加するユーザー） */
export type GroupParticipant = {
    id: string;
    name: string;
    email: string;
    details: ParticipantDetail[];
};


/**
 * グループの参加者を、名前の順に取得する。
 *
 * グループのイベントに一度でも登録されたユーザーと、グループの管理者を参加者とする。
 * グループの参加者から削除したユーザーは、その後にイベントへ登録された場合のみ含める。
 *
 * @param database - データベースクライアントまたはトランザクション
 * @param groupId - グループID
 * @returns グループの参加者（追加情報は、登録されている最も新しいイベントのもの）
 */
export async function getGroupParticipants(
    database: DatabaseOrTransaction,
    groupId: string,
): Promise<GroupParticipant[]> {
    const exclusions = eventGroupParticipantExclusions;
    const user = { id: users.id, name: users.name, email: users.email };

    const registered = await database
        .selectDistinctOn([users.id], { ...user, details: attendances.details })
        .from(attendances)
        .innerJoin(events, eq(events.id, attendances.eventId))
        .innerJoin(users, eq(users.id, attendances.userId))
        .leftJoin(exclusions, and(eq(exclusions.groupId, events.groupId), eq(exclusions.userId, users.id)))
        .where(and(
            eq(events.groupId, groupId),
            or(isNull(exclusions.userId), gt(attendances.createdAt, exclusions.excludedAt)),
        ))
        .orderBy(users.id, desc(events.createdAt));

    const administrators = await database
        .select(user)
        .from(users)
        .innerJoin(eventGroups, eq(eventGroups.id, groupId))
        .leftJoin(
            eventGroupAdministrators,
            and(eq(eventGroupAdministrators.groupId, groupId), eq(eventGroupAdministrators.userId, users.id)),
        )
        .leftJoin(exclusions, and(eq(exclusions.groupId, groupId), eq(exclusions.userId, users.id)))
        .where(and(
            or(eq(users.id, eventGroups.ownerId), isNotNull(eventGroupAdministrators.userId)),
            isNull(exclusions.userId),
        ));

    const registeredIds = new Set(registered.map(({ id }) => id));
    return [
        ...registered,
        ...administrators
            .filter(({ id }) => !registeredIds.has(id))
            .map((administrator) => ({ ...administrator, details: [] })),
    ].toSorted((a, b) => a.name.localeCompare(b.name, 'ja') || a.id.localeCompare(b.id));
}
