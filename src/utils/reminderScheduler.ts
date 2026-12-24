// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import 'server-only';

import { and, eq, lt, sql } from 'drizzle-orm';

import { ReminderScheduleStatus } from '@/db/enums';
import { events, reminderSchedules } from '@/db/schema';
import { getDatabase } from '@/lib/database';
import { logger } from '@/lib/logger';
import { findReminderEvent, getUnavailableReason, sendReminderMails } from '@/utils/reminder';
import { getReminderDueAt } from '@/utils/reminderTiming';


/** 送信時期を迎えた自動リマインドを確認する間隔（ミリ秒） */
const POLLING_INTERVAL_MS = 1000 * 60;

/**
 * 送信予定の日時からの遅れの上限（ミリ秒）。
 *
 * サーバーの停止や回答期限の変更により、大幅に遅れて送信されることを防ぐ。
 */
const MAX_DELAY_MS = 1000 * 60 * 60 * 6;

/** 送信処理が中断されたとみなすまでの時間（ミリ秒） */
const SENDING_TIMEOUT_MS = 1000 * 60 * 60;

type ReminderSchedule = typeof reminderSchedules.$inferSelect;
type ReminderOutcome = Pick<ReminderSchedule, 'status'> & Partial<ReminderSchedule>;

const globalForReminderScheduler = globalThis as unknown as { reminderTimer?: NodeJS.Timeout };


/**
 * 送信時期を迎えた自動リマインドを1件確保し、送信中の状態にする。
 *
 * 複数のサーバーが同時に実行しても同じリマインドを二重に送信しないよう、行をロックして確保する。
 *
 * @returns 確保した自動リマインド（なければ `undefined`）
 */
async function claimDueSchedule(): Promise<ReminderSchedule | undefined> {
    const database = await getDatabase();
    // `getReminderDueAt` と同じ計算
    const dueAt = sql`coalesce(${reminderSchedules.scheduledAt}, ${events.registrationEndsAt} - ${reminderSchedules.offsetMinutes} * interval '1 minute')`;
    return database.transaction(async (tx) => {
        const [due] = await tx
            .select({ id: reminderSchedules.id })
            .from(reminderSchedules)
            .innerJoin(events, eq(events.id, reminderSchedules.eventId))
            .where(and(
                eq(reminderSchedules.status, ReminderScheduleStatus.PENDING),
                sql`${dueAt} <= ${new Date().toISOString()}::timestamptz`,
            ))
            .orderBy(dueAt)
            .limit(1)
            .for('update', { of: reminderSchedules, skipLocked: true });
        if (!due) return;

        const [claimed] = await tx.update(reminderSchedules)
            .set({ status: ReminderScheduleStatus.SENDING, startedAt: new Date() })
            .where(eq(reminderSchedules.id, due.id))
            .returning();
        return claimed;
    });
}


/**
 * 自動リマインドを送信する。
 *
 * @param schedule - 自動リマインド
 * @returns 送信結果
 */
async function sendScheduledReminder(schedule: ReminderSchedule): Promise<ReminderOutcome> {
    const skip = (reason: string): ReminderOutcome => ({ status: ReminderScheduleStatus.SKIPPED, reason });

    const event = await findReminderEvent(schedule.eventId);
    if (!event) throw new Error('Event not found');

    const unavailableReason = getUnavailableReason(event);
    if (unavailableReason) return skip(unavailableReason);
    if (event.startsAt && event.startsAt <= new Date()) return skip('イベントの開始日時を過ぎています');
    const dueAt = getReminderDueAt(schedule, event.registrationEndsAt);
    if (dueAt && dueAt.getTime() < Date.now() - MAX_DELAY_MS) return skip('送信予定の日時を大幅に過ぎています');

    const { total, sent, failed } = await sendReminderMails(event, schedule.message ?? undefined);
    if (total === 0) return skip('未回答の参加者がいません');
    return {
        status: sent > 0 ? ReminderScheduleStatus.SENT : ReminderScheduleStatus.FAILED,
        sentCount: sent,
        failedCount: failed,
        reason: sent > 0 ? null : 'メールの送信に失敗しました',
    };
}


/**
 * 送信時期を迎えた自動リマインドをすべて送信する。
 */
async function processDueReminders(): Promise<void> {
    const database = await getDatabase();

    // 送信中にサーバーが停止したものは、二重に送信しないよう再送せずに失敗として記録する
    await database.update(reminderSchedules)
        .set({ status: ReminderScheduleStatus.FAILED, reason: '送信処理が中断されました（一部の参加者には送信済みの可能性があります）' })
        .where(and(
            eq(reminderSchedules.status, ReminderScheduleStatus.SENDING),
            lt(reminderSchedules.startedAt, new Date(Date.now() - SENDING_TIMEOUT_MS)),
        ));

    for (let schedule = await claimDueSchedule(); schedule; schedule = await claimDueSchedule()) {
        let outcome: ReminderOutcome;
        try {
            outcome = await sendScheduledReminder(schedule);
        } catch (e) {
            logger.error({ err: e, scheduleId: schedule.id }, 'Failed to send scheduled reminder');
            outcome = { status: ReminderScheduleStatus.FAILED, reason: '送信中にエラーが発生しました' };
        }
        await database.update(reminderSchedules).set(outcome).where(eq(reminderSchedules.id, schedule.id));
    }
}


/**
 * 自動リマインドの定期的な送信を開始する。
 */
export function startReminderScheduler(): void {
    // 開発環境での再読み込み時に、重複して実行しないようにする
    clearInterval(globalForReminderScheduler.reminderTimer);

    let isRunning = false;
    const run = async () => {
        if (isRunning) return;
        isRunning = true;
        try {
            await processDueReminders();
        } catch (e) {
            logger.error({ err: e }, 'Failed to process scheduled reminders');
        } finally {
            isRunning = false;
        }
    };

    globalForReminderScheduler.reminderTimer = setInterval(() => void run(), POLLING_INTERVAL_MS);
    void run();
}
