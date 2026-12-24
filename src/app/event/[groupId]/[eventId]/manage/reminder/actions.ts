// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use server';

import { and, asc, eq } from 'drizzle-orm';
import { refresh } from 'next/cache';
import { z } from 'zod';

import { ReminderScheduleStatus } from '@/db/enums';
import { events, reminderSchedules } from '@/db/schema';
import { getDatabase } from '@/lib/database';
import { failure, requireEventManager, success } from '@/utils/action';
import { describeSendFailure } from '@/utils/mailSender';
import { MailSenderUnavailableError } from '@/utils/mailSenderError';
import { findReminderEvent, findReminderTargets, getUnavailableReason, sendReminderMails } from '@/utils/reminder';
import { getReminderDueAt, REMINDER_OFFSETS } from '@/utils/reminderTiming';

import type { ActionResult } from '@/utils/action';


/** リマインドの送信状況 */
export type ReminderStatus = {
    targets: number;
    registrationEndsAt: string | null;
    unavailableReason: string | null;
};

/** リマインドの送信結果 */
export type ReminderResult = {
    message: string;
    total: number;
    sent: number;
    failed: number;
};

/** 自動リマインド */
export type ReminderScheduleItem = {
    id: string;
    /** 回答期限の何分前に送信するか（日時を直接指定した場合は `null`） */
    offsetMinutes: number | null;
    /** 送信予定の日時（送信処理の開始後は、開始した日時） */
    sendsAt: string | null;
    message: string | null;
    status: ReminderScheduleStatus;
    sentCount: number;
    failedCount: number;
    reason: string | null;
};

/** 自動リマインドの送信時期 */
export type ReminderTiming =
    | { type: 'beforeDeadline'; offsetMinutes: number }
    | { type: 'dateTime'; scheduledAt: string };

const MESSAGE_ERROR = 'メッセージは2000文字以内で入力してください';

/** 1つのイベントに登録できる、送信待ちの自動リマインドの数 */
const MAX_PENDING_SCHEDULES = 10;

const messageSchema = z.string().trim().max(2000).optional();

const timingSchema = z.discriminatedUnion('type', [
    z.object({
        type: z.literal('beforeDeadline'),
        offsetMinutes: z.number().refine((value) => REMINDER_OFFSETS.some(({ minutes }) => minutes === value)),
    }),
    z.object({ type: z.literal('dateTime'), scheduledAt: z.iso.datetime() }),
]);


/**
 * リマインドの送信状況（対象人数・送信できない理由）を取得する。
 *
 * @param groupId - グループID
 * @param eventId - イベントID
 * @returns 送信状況
 */
export async function getReminderStatus(groupId: string, eventId: string): Promise<ReminderStatus> {
    await requireEventManager(groupId, eventId);
    const event = await findReminderEvent(eventId);
    if (!event) throw new Error('Event not found');
    const targets = await findReminderTargets(eventId);
    return {
        targets: targets.length,
        registrationEndsAt: event.registrationEndsAt?.toISOString() ?? null,
        unavailableReason: getUnavailableReason(event),
    };
}


/**
 * 未回答の参加者にリマインドメールを送信する。
 *
 * @param groupId - グループID
 * @param eventId - イベントID
 * @param message - 本文に追記するメッセージ
 * @returns 送信結果
 */
export async function sendReminder(
    groupId: string,
    eventId: string,
    message?: string,
): Promise<ActionResult<ReminderResult>> {
    await requireEventManager(groupId, eventId);
    const parsed = messageSchema.safeParse(message);
    if (!parsed.success) return failure(MESSAGE_ERROR);

    const event = await findReminderEvent(eventId);
    if (!event) throw new Error('Event not found');
    const unavailableReason = getUnavailableReason(event);
    if (unavailableReason) return failure(unavailableReason);

    let result: Awaited<ReturnType<typeof sendReminderMails>>;
    try {
        result = await sendReminderMails(event, parsed.data || undefined);
    } catch (e) {
        if (e instanceof MailSenderUnavailableError) return failure(e.message);
        throw e;
    }
    const { total, sent, failed, errors } = result;
    if (total === 0) return failure('未回答の参加者がいません');
    if (sent === 0) return failure(describeSendFailure(errors, 'リマインドの送信に失敗しました'));
    return success({
        message: failed > 0
            ? `${sent}名にリマインドを送信しました（${failed}件は送信に失敗しました）`
            : `${sent}名にリマインドを送信しました`,
        total,
        sent,
        failed,
    });
}


/**
 * 自動リマインドの一覧を、送信日時の順に取得する。
 *
 * @param groupId - グループID
 * @param eventId - イベントID
 * @returns 自動リマインドの一覧
 */
export async function getReminderSchedules(groupId: string, eventId: string): Promise<ReminderScheduleItem[]> {
    await requireEventManager(groupId, eventId);
    const database = await getDatabase();
    const schedules = await database
        .select({ schedule: reminderSchedules, registrationEndsAt: events.registrationEndsAt })
        .from(reminderSchedules)
        .innerJoin(events, eq(events.id, reminderSchedules.eventId))
        .where(eq(reminderSchedules.eventId, eventId))
        .orderBy(asc(reminderSchedules.createdAt));

    return schedules
        .map(({ schedule, registrationEndsAt }) => ({
            id: schedule.id,
            offsetMinutes: schedule.offsetMinutes,
            sendsAt: (schedule.startedAt ?? getReminderDueAt(schedule, registrationEndsAt))?.toISOString() ?? null,
            message: schedule.message,
            status: schedule.status,
            sentCount: schedule.sentCount,
            failedCount: schedule.failedCount,
            reason: schedule.reason,
        }))
        .toSorted((a, b) => (a.sendsAt ?? '').localeCompare(b.sendsAt ?? ''));
}


/**
 * 自動リマインドを登録する。
 *
 * @param groupId - グループID
 * @param eventId - イベントID
 * @param timing - 送信時期
 * @param message - 本文に追記するメッセージ
 */
export async function createReminderSchedule(
    groupId: string,
    eventId: string,
    timing: ReminderTiming,
    message?: string,
): Promise<ActionResult> {
    await requireEventManager(groupId, eventId);
    const parsedMessage = messageSchema.safeParse(message);
    if (!parsedMessage.success) return failure(MESSAGE_ERROR);
    const parsedTiming = timingSchema.safeParse(timing);
    if (!parsedTiming.success) return failure('送信時期を正しく指定してください');

    const event = await findReminderEvent(eventId);
    if (!event) throw new Error('Event not found');

    const schedule = parsedTiming.data.type === 'beforeDeadline'
        ? { offsetMinutes: parsedTiming.data.offsetMinutes, scheduledAt: null }
        : { offsetMinutes: null, scheduledAt: new Date(parsedTiming.data.scheduledAt) };
    const dueAt = getReminderDueAt(schedule, event.registrationEndsAt);
    if (!dueAt) return failure('回答期限が設定されていません');
    if (dueAt <= new Date()) return failure('送信時期がすでに過ぎています');
    if (event.registrationEndsAt && dueAt >= event.registrationEndsAt) {
        return failure('回答期限より前の日時を指定してください');
    }
    if (event.startsAt && dueAt >= event.startsAt) return failure('イベントの開始より前の日時を指定してください');

    const database = await getDatabase();
    const pending = await database
        .select({ offsetMinutes: reminderSchedules.offsetMinutes, scheduledAt: reminderSchedules.scheduledAt })
        .from(reminderSchedules)
        .where(and(
            eq(reminderSchedules.eventId, eventId),
            eq(reminderSchedules.status, ReminderScheduleStatus.PENDING),
        ));
    if (pending.length >= MAX_PENDING_SCHEDULES) {
        return failure(`登録できる自動リマインドは${MAX_PENDING_SCHEDULES}件までです`);
    }
    if (pending.some((other) => getReminderDueAt(other, event.registrationEndsAt)?.getTime() === dueAt.getTime())) {
        return failure('同じ日時の自動リマインドがすでに登録されています');
    }

    await database.insert(reminderSchedules).values({ eventId, ...schedule, message: parsedMessage.data || null });
    refresh();
    return success();
}


/**
 * 送信待ちの自動リマインドを取り消す。
 *
 * @param groupId - グループID
 * @param eventId - イベントID
 * @param scheduleId - 自動リマインドのID
 */
export async function cancelReminderSchedule(
    groupId: string,
    eventId: string,
    scheduleId: string,
): Promise<ActionResult> {
    await requireEventManager(groupId, eventId);
    const database = await getDatabase();
    const deleted = await database.delete(reminderSchedules)
        .where(and(
            eq(reminderSchedules.id, scheduleId),
            eq(reminderSchedules.eventId, eventId),
            eq(reminderSchedules.status, ReminderScheduleStatus.PENDING),
        ))
        .returning({ id: reminderSchedules.id });
    refresh();
    if (deleted.length === 0) return failure('すでに送信が始まっているか、取り消されています');
    return success();
}
