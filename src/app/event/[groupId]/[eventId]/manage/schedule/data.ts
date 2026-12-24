// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import 'server-only';

import { and, eq, isNotNull } from 'drizzle-orm';

import { attendances, events, surveyResponses } from '@/db/schema';
import { getDatabase } from '@/lib/database';
import { requireEventManager } from '@/utils/action';
import { findSchedule, getScheduleStatus, parseScheduleResponse } from '@/utils/schedule';
import { findSurveyRecipients } from '@/utils/survey';

import type { DatabaseOrTransaction } from '@/lib/database';
import type { DecisionTarget, Schedule, ScheduleResponse, ScheduleStatus } from '@/utils/schedule';


/** 管理画面に表示する日程調整 */
export type ManagedSchedule = {
    id: string;
    status: ScheduleStatus;
    closesAt: string | null;
    schedule: Schedule;
    /** 現在の参加者（登録した順）と、その回答 */
    participants: ScheduleParticipant[];
};

/** 参加者と、日程調整への回答（未回答の場合は null） */
export type ScheduleParticipant = {
    userId: string;
    name: string;
    email: string;
    response: ScheduleResponse | null;
};


/**
 * 日程調整に届いたすべての回答を取得する。
 *
 * @param database - データベースクライアントまたはトランザクション
 * @param surveyId - 日程調整のID
 * @returns ユーザーIDごとの回答
 */
export async function getScheduleResponses(
    database: DatabaseOrTransaction,
    surveyId: string,
): Promise<Map<string, ScheduleResponse>> {
    const rows = await database
        .select({ userId: surveyResponses.userId, data: surveyResponses.data })
        .from(surveyResponses)
        .where(eq(surveyResponses.surveyId, surveyId));
    return new Map(rows.flatMap(({ userId, data }) => {
        const response = parseScheduleResponse(data);
        return response ? [[userId, response] as const] : [];
    }));
}


/**
 * 日程の確定に関わるイベントの状態を取得する。
 *
 * @param database - データベースクライアントまたはトランザクション
 * @param eventId - イベントID
 * @param lock - トランザクションの終了まで、他の処理によるイベントの変更を待たせるか
 * @returns イベントの状態
 */
export async function getDecisionTarget(
    database: DatabaseOrTransaction,
    eventId: string,
    lock = false,
): Promise<DecisionTarget> {
    const query = database
        .select({
            startsAt: events.startsAt,
            endsAt: events.endsAt,
            registrationEndsAt: events.registrationEndsAt,
        })
        .from(events)
        .where(eq(events.id, eventId));
    const [event] = await (lock ? query.for('no key update') : query);
    const invitedCount = await database.$count(
        attendances,
        and(eq(attendances.eventId, eventId), isNotNull(attendances.attendance)),
    );
    return {
        startsAt: event.startsAt?.toISOString() ?? null,
        endsAt: event.endsAt?.toISOString() ?? null,
        registrationEndsAt: event.registrationEndsAt?.toISOString() ?? null,
        invited: invitedCount > 0,
    };
}


/**
 * イベントの日程調整と、参加者ごとの回答を取得する。
 *
 * @param groupId - グループID
 * @param eventId - イベントID
 * @returns 日程調整（作成していない場合は null）
 */
export async function getManagedSchedule(groupId: string, eventId: string): Promise<ManagedSchedule | null> {
    await requireEventManager(groupId, eventId);
    const database = await getDatabase();
    const found = await findSchedule(database, eventId);
    if (!found) return null;

    const { survey, schedule } = found;
    const responses = await getScheduleResponses(database, survey.id);
    const participants = await findSurveyRecipients(eventId, survey.id);
    return {
        id: survey.id,
        status: getScheduleStatus(found),
        closesAt: survey.closesAt?.toISOString() ?? null,
        schedule,
        participants: participants.map(({ userId, name, email }) => ({
            userId,
            name,
            email,
            response: responses.get(userId) ?? null,
        })),
    };
}
