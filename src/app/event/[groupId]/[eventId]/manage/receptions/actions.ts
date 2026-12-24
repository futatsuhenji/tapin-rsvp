// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use server';

import { and, asc, eq } from 'drizzle-orm';
import { refresh } from 'next/cache';
import { z } from 'zod';

import { AdministratorRole, AttendanceType } from '@/db/enums';
import { attendances, eventFees, events, receptions, users } from '@/db/schema';
import { getDatabase } from '@/lib/database';
import { logger } from '@/lib/logger';
import { getMailTransporter } from '@/lib/nodemailer';
import { failure, requireEventRole, success } from '@/utils/action';
import { RECEPTION_EDIT_ROLES, RECEPTION_VIEW_ROLES, limitParticipantByRole } from '@/utils/administratorRole';
import { getEnvironmentValueOrThrow } from '@/utils/environ';
import { verifyReceptionCode } from '@/utils/receptionCode';

import type { DatabaseOrTransaction } from '@/lib/database';
import type { ActionResult } from '@/utils/action';


export type AttendanceStatus = AttendanceType;

export type Attendee = {
    id: string;
    name: string;
    /** メールアドレス（閲覧者には見せないため null） */
    email: string | null;
    response: AttendanceStatus;
    comment?: string | null;
    updatedAt: string;
    isRecepted: boolean;
    receptionUpdatedAt?: string | null;
    feeAmount: number | null;
    feePaid: number;
};

export type ReceptionData = {
    event: {
        name: string;
        place?: string | null;
        startsAt?: string | null;
        endsAt?: string | null;
    };
    reception: {
        total: number;
        checkedIn: number;
        pending: number;
    };
    fee: {
        totalDue: number;
        totalPaid: number;
        remaining: number;
    };
    attendees: Attendee[];
};

export type ReceptionUpdate = {
    userId: string;
    isRecepted?: boolean;
    receipted?: number;
    amount?: number;
};

const receptionUpdateSchema = z.object({
    userId: z.cuid(),
    isRecepted: z.boolean().optional(),
    receipted: z.number().int().nonnegative().optional(),
    amount: z.number().int().nonnegative().optional(),
}).refine((value) => value.isRecepted !== undefined || value.receipted !== undefined || value.amount !== undefined, {
    message: 'No update specified',
});


/**
 * 参加者の出欠情報を取得する。
 *
 * @param database - データベースクライアントまたはトランザクション
 * @param eventId - イベントID
 * @param userId - 参加者のユーザーID
 * @returns 出欠情報（参加者でなければ undefined）
 */
async function findAttendance(database: DatabaseOrTransaction, eventId: string, userId: string) {
    const [attendance] = await database
        .select({
            attendance: attendances.attendance,
            comment: attendances.comment,
            updatedAt: attendances.updatedAt,
            user: { id: users.id, name: users.name, email: users.email },
        })
        .from(attendances)
        .innerJoin(users, eq(users.id, attendances.userId))
        .where(and(eq(attendances.eventId, eventId), eq(attendances.userId, userId)));
    return attendance;
}


/**
 * 参加者の受付状況を取得する。
 *
 * @param database - データベースクライアントまたはトランザクション
 * @param eventId - イベントID
 * @param userId - 参加者のユーザーID
 * @returns 受付状況（未登録なら undefined）
 */
async function findReception(database: DatabaseOrTransaction, eventId: string, userId: string) {
    const [reception] = await database
        .select({ isRecepted: receptions.isRecepted, updatedAt: receptions.updatedAt })
        .from(receptions)
        .where(and(eq(receptions.eventId, eventId), eq(receptions.visitorId, userId)));
    return reception;
}


/**
 * 参加者の受付状況を設定する。
 *
 * @param database - データベースクライアントまたはトランザクション
 * @param eventId - イベントID
 * @param userId - 参加者のユーザーID
 * @param isRecepted - 受付済みかどうか
 * @returns 設定後の受付状況
 */
async function upsertReception(database: DatabaseOrTransaction, eventId: string, userId: string, isRecepted: boolean) {
    const [reception] = await database.insert(receptions)
        .values({ eventId, visitorId: userId, isRecepted })
        .onConflictDoUpdate({ target: [receptions.eventId, receptions.visitorId], set: { isRecepted } })
        .returning({ isRecepted: receptions.isRecepted, updatedAt: receptions.updatedAt });
    return reception;
}


/**
 * 参加者の会費の徴収状況を取得する。
 *
 * @param database - データベースクライアントまたはトランザクション
 * @param eventId - イベントID
 * @param userId - 参加者のユーザーID
 * @returns 会費の徴収状況（未設定なら undefined）
 */
async function findFee(database: DatabaseOrTransaction, eventId: string, userId: string) {
    const [fee] = await database
        .select({ amount: eventFees.amount, receipted: eventFees.receipted })
        .from(eventFees)
        .where(and(eq(eventFees.eventId, eventId), eq(eventFees.visitorId, userId)));
    return fee;
}


/**
 * 参加者の会費・徴収額を設定する。
 *
 * @param database - データベースクライアントまたはトランザクション
 * @param eventId - イベントID
 * @param userId - 参加者のユーザーID
 * @param fee - 会費と徴収額（省略した項目は変更しない。新規作成時は0とする）
 * @returns 設定後の会費の徴収状況
 */
async function upsertFee(
    database: DatabaseOrTransaction,
    eventId: string,
    userId: string,
    { amount, receipted }: { amount?: number; receipted?: number },
) {
    const [fee] = await database.insert(eventFees)
        .values({ eventId, visitorId: userId, amount: amount ?? 0, receipted: receipted ?? 0 })
        .onConflictDoUpdate({ target: [eventFees.eventId, eventFees.visitorId], set: { amount, receipted } })
        .returning({ amount: eventFees.amount, receipted: eventFees.receipted });
    return fee;
}


/**
 * 会費の金額を変更できない役割（受付担当）が、指定した内容で会費を更新できるか確認する。
 *
 * @param database - データベースクライアントまたはトランザクション
 * @param eventId - イベントID
 * @param userId - 参加者のユーザーID
 * @param fee - 会費と徴収額
 * @returns 更新できない理由（更新できる場合は null）
 */
async function checkFeeCollection(
    database: DatabaseOrTransaction,
    eventId: string,
    userId: string,
    { amount, receipted }: { amount?: number; receipted?: number },
): Promise<string | null> {
    if (amount === undefined && receipted === undefined) return null;
    const current = await findFee(database, eventId, userId);
    if (!current) return '会費が設定されていません';
    return amount === undefined || amount === current.amount
        ? null
        : '会費の金額は管理者だけが変更できます。画面を最新の状態に更新してください';
}


/**
 * 当日受付の状況を取得する。
 *
 * @param groupId - グループID
 * @param eventId - イベントID
 * @returns 受付状況
 */
export async function getReceptionData(groupId: string, eventId: string): Promise<ReceptionData> {
    const { role } = await requireEventRole(groupId, eventId, RECEPTION_VIEW_ROLES);
    const database = await getDatabase();
    const event = await database.query.events.findFirst({
        where: eq(events.id, eventId),
        columns: { name: true, place: true, startsAt: true, endsAt: true },
        with: {
            attendances: {
                columns: { attendance: true, comment: true, updatedAt: true },
                with: { user: { columns: { id: true, name: true, email: true } } },
                orderBy: [asc(attendances.createdAt)],
            },
            receptions: {
                columns: { visitorId: true, isRecepted: true, updatedAt: true },
            },
            feeReceipts: {
                columns: { visitorId: true, amount: true, receipted: true },
            },
        },
    });
    if (!event) throw new Error('Event not found');

    const receptionMap = new Map(event.receptions.map((reception) => [reception.visitorId, reception] as const));
    const feeMap = new Map(event.feeReceipts.map((fee) => [fee.visitorId, fee] as const));

    const attendees = event.attendances
        .map((attendance): Attendee => {
            const reception = receptionMap.get(attendance.user.id);
            const fee = feeMap.get(attendance.user.id);
            return {
                ...limitParticipantByRole(attendance.user, role),
                response: attendance.attendance ?? AttendanceType.UNANSWERED,
                comment: attendance.comment,
                updatedAt: attendance.updatedAt.toISOString(),
                isRecepted: reception?.isRecepted ?? false,
                receptionUpdatedAt: reception?.updatedAt.toISOString() ?? null,
                feeAmount: fee?.amount ?? null,
                feePaid: fee?.receipted ?? 0,
            };
        })
        // eslint-disable-next-line unicorn/no-array-sort
        .sort((a, b) => a.name.localeCompare(b.name, 'ja') || (a.email ?? '').localeCompare(b.email ?? '', 'ja'));

    const checkedIn = attendees.filter((attendee) => attendee.isRecepted).length;
    const feeTotal = attendees.reduce((sum, attendee) => sum + (attendee.feeAmount ?? 0), 0);
    const feePaid = attendees.reduce((sum, attendee) => sum + attendee.feePaid, 0);

    return {
        event: {
            name: event.name,
            place: event.place,
            startsAt: event.startsAt?.toISOString() ?? null,
            endsAt: event.endsAt?.toISOString() ?? null,
        },
        reception: {
            total: attendees.length,
            checkedIn,
            pending: attendees.length - checkedIn,
        },
        fee: {
            totalDue: feeTotal,
            totalPaid: feePaid,
            remaining: Math.max(feeTotal - feePaid, 0),
        },
        attendees,
    };
}


/**
 * 参加者の受付状況・会費の徴収状況を更新する。
 *
 * 徴収額が指定された場合は、参加者に領収メールを送信する。
 * 受付担当は、設定済みの会費の徴収だけを行える（会費の金額は変更できない）。
 *
 * @param groupId - グループID
 * @param eventId - イベントID
 * @param update - 更新内容
 * @returns 更新後の参加者情報
 */
export async function updateReception(
    groupId: string,
    eventId: string,
    update: ReceptionUpdate,
): Promise<ActionResult<Attendee>> {
    const { role } = await requireEventRole(groupId, eventId, RECEPTION_EDIT_ROLES);
    const canEditFeeAmount = role === AdministratorRole.ADMINISTRATOR;
    const parsed = receptionUpdateSchema.safeParse(update);
    if (!parsed.success) return failure('更新内容が正しくありません');
    const { userId, isRecepted, receipted, amount } = parsed.data;

    const database = await getDatabase();
    const transporter = await getMailTransporter();
    return await database.transaction(async (tx) => {
        const [event] = await tx.select({ name: events.name }).from(events).where(eq(events.id, eventId));
        if (!event) throw new Error('Event not found');

        const attendance = await findAttendance(tx, eventId, userId);
        if (!attendance) return failure('参加者が見つかりません');

        const feeError = canEditFeeAmount
            ? null
            : await checkFeeCollection(tx, eventId, userId, { amount, receipted });
        if (feeError) return failure(feeError);

        const reception = isRecepted === undefined
            ? await findReception(tx, eventId, userId)
            : await upsertReception(tx, eventId, userId, isRecepted);

        const fee = (receipted !== undefined || amount !== undefined)
            ? await upsertFee(tx, eventId, userId, { amount: canEditFeeAmount ? amount : undefined, receipted })
            : await findFee(tx, eventId, userId);

        if (typeof receipted === 'number' && receipted > 0 && attendance.user.email && event.name) {
            const receiptAtText = new Date().toLocaleString('ja-JP', { timeZone: 'Asia/Tokyo' });
            const remainingDue = typeof fee?.amount === 'number' ? Math.max(fee.amount - receipted, 0) : null;
            const remainingText = remainingDue && remainingDue > 0 ? `\n未収金額: ${remainingDue} 円` : '';

            // 応答を遅らせないよう、メール送信の完了は待たない。
            transporter
                .sendMail({
                    from: `Tap'n出欠 <${await getEnvironmentValueOrThrow('SMTP_USER')}>`,
                    to: attendance.user.email,
                    subject: '会費領収書のご案内',
                    text: `${attendance.user.name ?? ''} 様\n\nイベント「${event.name}」の会費を領収しました。\n領収金額: ${receipted} 円${remainingText}\n領収日時: ${receiptAtText}\n\n本メールにお心当たりがない場合はこのまま破棄してください。`,
                })
                .catch((e) => {
                    logger.error({ err: e }, 'Failed to send receipt email');
                });
        }

        return success<Attendee>({
            ...attendance.user,
            response: attendance.attendance ?? AttendanceType.UNANSWERED,
            comment: attendance.comment,
            updatedAt: attendance.updatedAt.toISOString(),
            isRecepted: reception?.isRecepted ?? false,
            receptionUpdatedAt: reception?.updatedAt.toISOString() ?? null,
            feeAmount: fee?.amount ?? null,
            feePaid: fee?.receipted ?? 0,
        });
    });
}


/** 受付用QRコードによる受付の結果 */
export type CheckinResult = {
    alreadyCheckedIn: boolean;
    attendee: Attendee;
};


/**
 * 参加者が提示した受付用QRコード（受付コード）で受付する。
 *
 * @param groupId - グループID
 * @param eventId - イベントID
 * @param code - 読み取った受付コード
 * @returns 受付結果
 */
export async function checkinByCode(groupId: string, eventId: string, code: string): Promise<ActionResult<CheckinResult>> {
    await requireEventRole(groupId, eventId, RECEPTION_EDIT_ROLES);
    const parsed = z.string().trim().min(1).max(200).safeParse(code);
    if (!parsed.success) return failure('このイベントの受付用QRコードではありません');

    const userId = await verifyReceptionCode(eventId, parsed.data);
    if (!userId) return failure('このイベントの受付用QRコードではありません');

    const database = await getDatabase();
    const attendance = await findAttendance(database, eventId, userId);
    if (!attendance) return failure('参加者が見つかりません');

    const before = await findReception(database, eventId, userId);
    const reception = before?.isRecepted
        ? before
        : await upsertReception(database, eventId, userId, true);
    const fee = await findFee(database, eventId, userId);

    return success<CheckinResult>({
        alreadyCheckedIn: Boolean(before?.isRecepted),
        attendee: {
            ...attendance.user,
            response: attendance.attendance ?? AttendanceType.UNANSWERED,
            comment: attendance.comment,
            updatedAt: attendance.updatedAt.toISOString(),
            isRecepted: reception.isRecepted,
            receptionUpdatedAt: reception.updatedAt.toISOString(),
            feeAmount: fee?.amount ?? null,
            feePaid: fee?.receipted ?? 0,
        },
    });
}


/**
 * 受付の一覧から、参加者の受付状況・会費の徴収状況を更新する。表示中の一覧も最新の状態にする。
 *
 * @param groupId - グループID
 * @param eventId - イベントID
 * @param update - 更新内容
 * @returns 更新後の参加者情報
 */
export async function updateReceptionInList(
    groupId: string,
    eventId: string,
    update: ReceptionUpdate,
): Promise<ActionResult<Attendee>> {
    const result = await updateReception(groupId, eventId, update);
    if (result.ok) refresh();
    return result;
}


/**
 * 受付の一覧を開いたまま、受付用QRコードで受付する。表示中の一覧も最新の状態にする。
 *
 * @param groupId - グループID
 * @param eventId - イベントID
 * @param code - 読み取った受付コード
 * @returns 受付結果
 */
export async function checkinInList(groupId: string, eventId: string, code: string): Promise<ActionResult<CheckinResult>> {
    const result = await checkinByCode(groupId, eventId, code);
    if (result.ok) refresh();
    return result;
}
