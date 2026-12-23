// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use server';

import { and, eq, inArray } from 'drizzle-orm';
import { refresh } from 'next/cache';
import { z } from 'zod';

import { getDecisionTarget, getScheduleResponses } from './data';
import { events, surveyResponses, surveys } from '@/db/schema';
import { getDatabase } from '@/lib/database';
import { failure, requireEventManager, success } from '@/utils/action';
import { buildAttendanceAuthUrl, buildSchedulePath } from '@/utils/attendance';
import { formatDateTime } from '@/utils/dateTime';
import { buildSurveyMail } from '@/utils/mailTemplates';
import {
    SCHEDULE_TYPES,
    findSchedule,
    getDecisionWarnings,
    getScheduleStatus,
    hasAnsweredAll,
    isSamePeriod,
    parseSchedule,
    reviseSchedule,
} from '@/utils/schedule';
import { NAMED_SCHEDULE_NOTICE, formatPeriod } from '@/utils/scheduleLabels';
import { findSurveyRecipients, lockSurvey, selectSurveyRecipients, sendSurveyMails } from '@/utils/survey';

import type { DatabaseOrTransaction } from '@/lib/database';
import type { ActionResult } from '@/utils/action';
import type { DecisionWarning, ScheduleInput, ScheduleSurvey } from '@/utils/schedule';


const NOT_FOUND = '日程調整が見つかりません。ページを読み込み直してください';
const STATUS_CHANGED = '状態が変わっています。ページを読み込み直してください';


/** 日程調整を取得し、トランザクションの終了まで、他の処理による変更と回答の受付を待たせる */
async function lockSchedule(
    tx: DatabaseOrTransaction,
    eventId: string,
    surveyId: string,
): Promise<ScheduleSurvey | null> {
    const survey = await lockSurvey(tx, { eventId, surveyId, types: SCHEDULE_TYPES });
    const schedule = survey && parseSchedule(survey.data);
    return schedule ? { survey, schedule } : null;
}


/**
 * 日程調整を作成または更新する。
 *
 * @param groupId - グループID
 * @param eventId - イベントID
 * @param surveyId - 日程調整のID（新しく作成する場合は null）
 * @param input - 日程調整の内容
 */
export async function saveSchedule(
    groupId: string,
    eventId: string,
    surveyId: string | null,
    input: ScheduleInput,
): Promise<ActionResult> {
    await requireEventManager(groupId, eventId);
    const database = await getDatabase();
    return database.transaction(async (tx): Promise<ActionResult> => {
        if (surveyId === null) {
            // 同時に作成されても1つだけになるよう、イベントごとに順番に処理する
            await tx.select({ id: events.id }).from(events).where(eq(events.id, eventId)).for('no key update');
            const count = await tx.$count(
                surveys,
                and(eq(surveys.eventId, eventId), inArray(surveys.type, [...SCHEDULE_TYPES])),
            );
            if (count > 0) return failure('日程調整はすでに作成されています。ページを読み込み直してください');
            const created = reviseSchedule(null, input, new Set());
            if (!created.ok) return created;
            const { schedule, closesAt } = created.data;
            await tx.insert(surveys).values({ eventId, type: SCHEDULE_TYPES[0], closesAt, data: schedule });
            return success();
        }

        const current = await lockSchedule(tx, eventId, surveyId);
        if (!current) return failure(NOT_FOUND);
        if (current.schedule.decision) return failure('日程が確定しているため、編集できません');
        const responses = await getScheduleResponses(tx, surveyId);
        const answeredIds = new Set([...responses.values()].flatMap(({ answers }) => Object.keys(answers)));
        const revised = reviseSchedule(current.schedule, input, answeredIds);
        if (!revised.ok) return revised;
        const { schedule, closesAt } = revised.data;
        await tx.update(surveys).set({ closesAt, data: schedule }).where(eq(surveys.id, surveyId));
        return success();
    });
}


/**
 * 日程調整の受付状況を変更する。日程が確定している間は変更できない。
 *
 * @param groupId - グループID
 * @param eventId - イベントID
 * @param surveyId - 日程調整のID
 * @param operation - 行う操作（publish: 公開する、close: 受付を終了する、reopen: 受付を再開する）
 */
export async function changeScheduleStatus(
    groupId: string,
    eventId: string,
    surveyId: string,
    operation: 'publish' | 'close' | 'reopen',
): Promise<ActionResult> {
    await requireEventManager(groupId, eventId);
    const parsed = z.enum(['publish', 'close', 'reopen']).safeParse(operation);
    if (!parsed.success) return failure('操作が正しくありません');

    const database = await getDatabase();
    const result = await database.transaction(async (tx): Promise<ActionResult> => {
        const current = await lockSchedule(tx, eventId, surveyId);
        if (!current) return failure(NOT_FOUND);

        const now = new Date();
        const expected = { publish: 'draft', close: 'open', reopen: 'closed' }[parsed.data];
        if (getScheduleStatus(current, now) !== expected) return failure(STATUS_CHANGED);
        const { closesAt } = current.survey;
        if (parsed.data !== 'close' && closesAt && closesAt <= now) {
            return failure('締切を過ぎています。編集画面で締切を変更してください');
        }

        const update = {
            publish: { publishedAt: now },
            close: { closedAt: now },
            reopen: { closedAt: null },
        }[parsed.data];
        await tx.update(surveys).set(update).where(eq(surveys.id, surveyId));
        return success();
    });
    if (result.ok) refresh();
    return result;
}


/**
 * 日程調整を、届いた回答とともに削除する。イベントの日時は変更しない。
 *
 * @param groupId - グループID
 * @param eventId - イベントID
 * @param surveyId - 日程調整のID
 */
export async function deleteSchedule(groupId: string, eventId: string, surveyId: string): Promise<ActionResult> {
    await requireEventManager(groupId, eventId);
    const database = await getDatabase();
    const result = await database.transaction(async (tx): Promise<ActionResult> => {
        const survey = await lockSurvey(tx, { eventId, surveyId, types: SCHEDULE_TYPES });
        if (!survey) return failure(NOT_FOUND);
        await tx.delete(surveyResponses).where(eq(surveyResponses.surveyId, survey.id));
        await tx.delete(surveys).where(eq(surveys.id, survey.id));
        return success();
    });
    if (result.ok) refresh();
    return result;
}


/**
 * 候補日に日程を確定し、イベントの日時に反映して、回答の受付を終了する。確定した日程の変更にも用いる。
 *
 * @param groupId - グループID
 * @param eventId - イベントID
 * @param surveyId - 日程調整のID
 * @param input - 確定する候補日のIDと、管理者が確認した事項
 */
export async function decideSchedule(
    groupId: string,
    eventId: string,
    surveyId: string,
    input: { candidateId: string; confirmed: DecisionWarning[] },
): Promise<ActionResult> {
    await requireEventManager(groupId, eventId);
    const parsed = z.object({ candidateId: z.string(), confirmed: z.array(z.string()) }).safeParse(input);
    if (!parsed.success) return failure('操作が正しくありません');
    const { candidateId, confirmed } = parsed.data;

    const database = await getDatabase();
    const result = await database.transaction(async (tx): Promise<ActionResult> => {
        const current = await lockSchedule(tx, eventId, surveyId);
        if (!current) return failure(NOT_FOUND);
        const { survey, schedule } = current;
        const now = new Date();
        if (getScheduleStatus(current, now) === 'draft') return failure('公開していない日程調整は確定できません');
        const candidate = schedule.candidates.find(({ id }) => id === candidateId);
        if (!candidate) return failure('候補日が見つかりません。ページを読み込み直してください');

        const event = await getDecisionTarget(tx, eventId, true);
        if (getDecisionWarnings(candidate, event, now).some((warning) => !confirmed.includes(warning))) {
            return failure('イベントの状態が変わりました。内容を確認して、もう一度確定してください');
        }

        // 確定した日程を変更する場合は、最初に確定する前の日時を引き継ぐ
        const { decision } = schedule;
        const decided = schedule.candidates.find(({ id }) => id === decision?.candidateId);
        const previous = decision && decided && isSamePeriod(decided, event)
            ? decision.previous
            : { startsAt: event.startsAt, endsAt: event.endsAt };
        await tx.update(events)
            .set({
                startsAt: new Date(candidate.startsAt),
                endsAt: candidate.endsAt ? new Date(candidate.endsAt) : null,
            })
            .where(eq(events.id, eventId));
        await tx.update(surveys)
            .set({
                closedAt: survey.closedAt ?? now,
                data: { ...schedule, decision: { candidateId, decidedAt: now.toISOString(), previous } },
            })
            .where(eq(surveys.id, surveyId));
        return success();
    });
    // 失敗した場合も、画面に表示している確認事項などを最新にする
    refresh();
    return result;
}


/**
 * 日程の確定を取り消し、イベントの日時を確定する前の日時に戻す。回答の受付は再開しない。
 *
 * 確定した後にイベントの日時が変更されている場合は、イベントの日時を変更しない。
 *
 * @param groupId - グループID
 * @param eventId - イベントID
 * @param surveyId - 日程調整のID
 */
export async function cancelScheduleDecision(
    groupId: string,
    eventId: string,
    surveyId: string,
): Promise<ActionResult> {
    await requireEventManager(groupId, eventId);
    const database = await getDatabase();
    const result = await database.transaction(async (tx): Promise<ActionResult> => {
        const current = await lockSchedule(tx, eventId, surveyId);
        if (!current) return failure(NOT_FOUND);
        const { schedule } = current;
        const { decision } = schedule;
        if (!decision) return failure(STATUS_CHANGED);

        const event = await getDecisionTarget(tx, eventId, true);
        const decided = schedule.candidates.find(({ id }) => id === decision.candidateId);
        if (decided && isSamePeriod(decided, event)) {
            const { startsAt, endsAt } = decision.previous;
            await tx.update(events)
                .set({ startsAt: startsAt ? new Date(startsAt) : null, endsAt: endsAt ? new Date(endsAt) : null })
                .where(eq(events.id, eventId));
        }
        await tx.update(surveys).set({ data: { ...schedule, decision: null } }).where(eq(surveys.id, surveyId));
        return success();
    });
    if (result.ok) refresh();
    return result;
}


/** 参加者に送るメール（invitation: 回答の案内、decision: 確定した日程のお知らせ） */
export type ScheduleMailKind = 'invitation' | 'decision';


/**
 * 日程調整の案内メール、または確定した日程を知らせるメールを送信する。
 *
 * @param groupId - グループID
 * @param eventId - イベントID
 * @param surveyId - 日程調整のID
 * @param options - メールの種類、未回答の候補日がある参加者だけに送るか（案内メールのみ）、本文に追記するメッセージ
 * @returns 送信件数・失敗した件数・失敗のうち不達の件数
 */
export async function sendScheduleMail(
    groupId: string,
    eventId: string,
    surveyId: string,
    options: { kind: ScheduleMailKind; unansweredOnly: boolean; message?: string },
): Promise<ActionResult<{ sent: number; failed: number; undeliverable: number }>> {
    await requireEventManager(groupId, eventId);
    const parsed = z.object({
        kind: z.enum(['invitation', 'decision']),
        unansweredOnly: z.boolean(),
        message: z.string().trim().max(2000).optional(),
    }).safeParse(options);
    if (!parsed.success) return failure('メッセージは2000文字以内で入力してください');
    const { kind, unansweredOnly, message } = parsed.data;

    const database = await getDatabase();
    const current = await findSchedule(database, eventId);
    if (!current || current.survey.id !== surveyId) return failure(NOT_FOUND);
    const { survey, schedule } = current;
    if (getScheduleStatus(current) !== (kind === 'invitation' ? 'open' : 'decided')) return failure(STATUS_CHANGED);

    const [event] = await database
        .select({ name: events.name, place: events.place, startsAt: events.startsAt, endsAt: events.endsAt })
        .from(events)
        .where(eq(events.id, eventId));
    const content = kind === 'invitation'
        ? {
            subject: `「${event.name}」日程調整のお願い`,
            summary: `「${event.name}」の日程を決めるため、候補日のご都合をお聞かせください。`,
            title: '候補日',
            description: [
                schedule.candidates.map((candidate) => `・${formatPeriod(candidate)}`).join('\n'),
                schedule.description,
            ].filter(Boolean).join('\n\n'),
            deadline: survey.closesAt
                && formatDateTime(survey.closesAt.toISOString(), undefined, { month: 'long', weekday: 'short' }),
            note: `${NAMED_SCHEDULE_NOTICE}このメールのボタンはあなた専用のため、ほかの人に転送しないでください。`,
            buttonLabel: '日程を回答',
        }
        : {
            subject: `「${event.name}」の日程が決まりました`,
            summary: `「${event.name}」の日程が決まりました。`,
            title: formatPeriod({
                startsAt: event.startsAt?.toISOString() ?? null,
                endsAt: event.endsAt?.toISOString() ?? null,
            }),
            description: event.place ? `場所: ${event.place}` : undefined,
            deadline: null,
            note: 'このメールのボタンはあなた専用のため、ほかの人に転送しないでください。',
            buttonLabel: '日程を確認',
        };

    const responses = await getScheduleResponses(database, surveyId);
    // 回答した後に候補日が追加された参加者も、未回答として扱う
    const registered = await findSurveyRecipients(eventId, surveyId);
    const participants = registered.map((recipient) => ({
        ...recipient,
        hasResponded: hasAnsweredAll(schedule, responses.get(recipient.userId) ?? null),
    }));
    const recipients = selectSurveyRecipients(participants, 'all', kind === 'invitation' && unansweredOnly);

    const { subject, ...body } = content;
    return sendSurveyMails(eventId, recipients, (recipient) => ({
        subject,
        ...buildSurveyMail({
            ...body,
            userName: recipient.name,
            message,
            url: buildAttendanceAuthUrl({
                origin: process.env.NEXT_PUBLIC_APP_URL!,
                token: recipient.secret,
                redirectPath: buildSchedulePath({ groupId, eventId }),
            }),
        }),
    }));
}
