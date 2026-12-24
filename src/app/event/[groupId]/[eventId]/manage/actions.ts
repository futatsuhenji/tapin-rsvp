// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use server';

import cuid from 'cuid';
import { and, desc, eq, inArray, isNotNull, isNull, sql } from 'drizzle-orm';
import { refresh } from 'next/cache';
import { z } from 'zod';

import { AdministratorRole, AttendanceType } from '@/db/enums';
import {
    attendanceHistories,
    attendances,
    eventFees,
    events,
    receptions,
    surveyResponses,
    surveys,
    users,
} from '@/db/schema';
import { getDatabase } from '@/lib/database';
import { logger } from '@/lib/logger';
import { failure, requireEventManager, requireEventRole, success } from '@/utils/action';
import { ATTENDANCE_VIEW_ROLES, limitParticipantByRole } from '@/utils/administratorRole';
import { parseCsv, resolveColumnIndex } from '@/utils/csv';
import { getEventMailSender } from '@/utils/eventMail';
import { recordDeliveryResults, sendMails } from '@/utils/mailSender';
import { buildInvitationMail } from '@/utils/mailTemplates';
import { collectDetailLabels, mergeDetails, parseDetailColumns, validateDetails } from '@/utils/participantDetails';

import type { ParticipantDetail } from '@/db/schema';
import type { DatabaseOrTransaction, Transaction } from '@/lib/database';
import type { ActionResult } from '@/utils/action';


export type AttendanceStatus = AttendanceType;

export type Attendee = {
    id: string;
    name: string;
    /** メールアドレス（閲覧者には見せないため null） */
    email: string | null;
    status: AttendanceStatus;
    isMailOpened: boolean;
    comment: string | null;
    updatedAt: string;
    /** メールが不達となった日時（不達でなければ null） */
    deliveryFailedAt: string | null;
    /** 不達時に送信先サーバーから返されたエラー（宛先を含むため、閲覧者には見せない） */
    deliveryError: string | null;
    /** 追加情報（閲覧者には見せないため空） */
    details: ParticipantDetail[];
};

export type ManageData = {
    event: {
        name: string;
        description: string | null;
        place: string | null;
        mapUrl: string | null;
        startsAt: string | null;
        endsAt: string | null;
        registrationEndsAt: string | null;
    };
    invitation: {
        hasMail: boolean;
        sentAt: string | null;
        mailSent: boolean;
    };
    mailOpen: {
        opened: number;
        total: number;
        rate: number;
    };
    delivery: { undeliverable: number };
    attendance: {
        total: number;
        presence: number;
        partial: number;
        absence: number;
        unanswered: number;
        /** 未回答のうち招待メールを開封済みの人数（`unanswered` の内数） */
        opened: number;
    };
    attendees: Attendee[];
    /** 参加者の追加情報に使われている項目名 */
    detailLabels: string[];
};

export type FeeData = {
    standardAmount: number | null;
    summary: {
        totalDue: number;
        totalPaid: number;
        remaining: number;
    };
};

export type ImportSummary = {
    dataRows: number;
    validRows: number;
    processed: number;
    createdUsers: number;
    createdAttendances: number;
    /** すでに参加者で、追加情報を加えた件数 */
    updatedDetails: number;
    mailed: number;
    /** 招待メールの送信に失敗した件数 */
    mailFailed: number;
    /** 招待メールが不達となった件数（`mailFailed` の内数） */
    mailUndeliverable: number;
    skipped: {
        empty: number;
        invalidEmail: number;
        duplicate: number;
    };
    mailSent: boolean;
};

type ParsedCsvRow = {
    email: string;
    name?: string;
    details: ParticipantDetail[];
};

const MAX_IMPORT_ROWS = 2000;
const MAX_IMPORT_FILE_SIZE = 1_500_000;
const emailSchema = z.email();


/**
 * イベント管理ダッシュボードの情報を取得する。
 *
 * @param groupId - グループID
 * @param eventId - イベントID
 * @returns ダッシュボードの情報
 */
export async function getManageData(groupId: string, eventId: string): Promise<ManageData> {
    const { role } = await requireEventRole(groupId, eventId, ATTENDANCE_VIEW_ROLES);
    const database = await getDatabase();
    const event = await database.query.events.findFirst({
        where: eq(events.id, eventId),
        columns: {
            name: true,
            description: true,
            place: true,
            mapUrl: true,
            startsAt: true,
            endsAt: true,
            registrationEndsAt: true,
        },
        with: {
            eventMail: { columns: { updatedAt: true } },
            attendances: {
                columns: {
                    attendance: true,
                    comment: true,
                    updatedAt: true,
                    isMailOpened: true,
                    deliveryFailedAt: true,
                    deliveryError: true,
                    details: true,
                    createdAt: true,
                },
                with: { user: { columns: { id: true, name: true, email: true } } },
                orderBy: [desc(attendances.updatedAt)],
            },
        },
    });
    if (!event) throw new Error('Event not found');

    const counts: ManageData['attendance'] = {
        total: event.attendances.length,
        presence: 0,
        partial: 0,
        absence: 0,
        unanswered: 0,
        opened: 0,
    };

    const attendees = event.attendances.map((attendance): Attendee => {
        const status = attendance.attendance ?? AttendanceType.UNANSWERED;
        if (status === AttendanceType.PRESENCE) counts.presence += 1;
        if (status === AttendanceType.PRESENCE_PARTIALLY) counts.partial += 1;
        if (status === AttendanceType.ABSENCE) counts.absence += 1;
        if (status === AttendanceType.UNANSWERED) {
            counts.unanswered += 1;
            if (attendance.isMailOpened) counts.opened += 1;
        }

        return {
            ...limitParticipantByRole(attendance.user, role),
            status,
            isMailOpened: attendance.isMailOpened,
            comment: attendance.comment,
            updatedAt: attendance.updatedAt.toISOString(),
            deliveryFailedAt: attendance.deliveryFailedAt?.toISOString() ?? null,
            deliveryError: role === AdministratorRole.VIEWER ? null : attendance.deliveryError,
            details: role === AdministratorRole.VIEWER ? [] : attendance.details,
        };
    });
    // 回答の更新によって項目の順序が変わらないよう、参加者を追加した順に集める
    const detailLabels = role === AdministratorRole.VIEWER
        ? []
        : collectDetailLabels(event.attendances.toSorted((a, b) => (
            // 一括で追加した参加者は、追加した日時が同じになる
            a.createdAt.getTime() - b.createdAt.getTime() || a.user.id.localeCompare(b.user.id)
        )));

    const openedCount = event.attendances.filter((attendance) => attendance.isMailOpened).length;
    const undeliverableCount = event.attendances.filter((attendance) => attendance.deliveryFailedAt).length;

    return {
        event: {
            name: event.name,
            description: event.description,
            place: event.place,
            mapUrl: event.mapUrl,
            startsAt: event.startsAt?.toISOString() ?? null,
            endsAt: event.endsAt?.toISOString() ?? null,
            registrationEndsAt: event.registrationEndsAt?.toISOString() ?? null,
        },
        invitation: {
            hasMail: Boolean(event.eventMail),
            sentAt: event.eventMail?.updatedAt.toISOString() ?? null,
            mailSent: event.attendances.some((attendance) => attendance.attendance !== null),
        },
        mailOpen: {
            opened: openedCount,
            total: counts.total,
            rate: counts.total > 0 ? openedCount / counts.total : 0,
        },
        attendance: counts,
        delivery: { undeliverable: undeliverableCount },
        attendees,
        detailLabels,
    };
}


function deriveStandardAmount(amounts: Array<number | null>): number | null {
    const counts = new Map<number, number>();
    for (const value of amounts) {
        if (typeof value === 'number' && Number.isFinite(value)) counts.set(value, (counts.get(value) ?? 0) + 1);
    }
    let standard: number | null = null;
    let max = 0;
    for (const [value, count] of counts.entries()) {
        if (count > max) {
            max = count;
            standard = value;
        }
    }
    return standard;
}


async function buildFeeData(eventId: string): Promise<FeeData> {
    const database = await getDatabase();
    const event = await database.query.events.findFirst({
        where: eq(events.id, eventId),
        columns: {},
        with: {
            attendances: { columns: { userId: true } },
            feeReceipts: { columns: { visitorId: true, amount: true, receipted: true } },
        },
    });
    if (!event) throw new Error('Event not found');

    const feeMap = new Map(event.feeReceipts.map((fee) => [fee.visitorId, fee] as const));
    const fees = event.attendances.map(({ userId }) => feeMap.get(userId));
    const totalDue = fees.reduce((sum, fee) => sum + (fee?.amount ?? 0), 0);
    const totalPaid = fees.reduce((sum, fee) => sum + (fee?.receipted ?? 0), 0);

    return {
        standardAmount: deriveStandardAmount(fees.map((fee) => fee?.amount ?? null)),
        summary: {
            totalDue,
            totalPaid,
            remaining: Math.max(totalDue - totalPaid, 0),
        },
    };
}


/**
 * 会費の設定状況を取得する。
 *
 * @param groupId - グループID
 * @param eventId - イベントID
 * @returns 会費の設定状況
 */
export async function getFeeData(groupId: string, eventId: string): Promise<FeeData> {
    await requireEventRole(groupId, eventId, ATTENDANCE_VIEW_ROLES);
    return await buildFeeData(eventId);
}


/**
 * 標準会費を全参加者に適用する。
 *
 * @param groupId - グループID
 * @param eventId - イベントID
 * @param amount - 標準会費（円）
 */
export async function applyStandardFee(groupId: string, eventId: string, amount: number): Promise<ActionResult> {
    await requireEventManager(groupId, eventId);
    const parsed = z.number().int().nonnegative().safeParse(amount);
    if (!parsed.success) return failure('0以上の数値を入力してください');

    const database = await getDatabase();
    await database.transaction(async (tx) => {
        const attendees = await tx
            .select({ userId: attendances.userId })
            .from(attendances)
            .where(eq(attendances.eventId, eventId));
        if (attendees.length === 0) return;

        // 徴収済みの金額は、新しい会費を上限とする
        await tx.insert(eventFees)
            .values(attendees.map((attendee) => ({
                eventId,
                visitorId: attendee.userId,
                amount: parsed.data,
                receipted: 0,
            })))
            .onConflictDoUpdate({
                target: [eventFees.eventId, eventFees.visitorId],
                set: { amount: parsed.data, receipted: sql`least(${eventFees.receipted}, ${parsed.data})` },
            });
    });

    refresh();
    return success();
}


/**
 * 参加者の追加情報を置き換える。
 *
 * @param database - データベースクライアントまたはトランザクション
 * @param eventId - イベントID
 * @param userId - 参加者のユーザーID
 * @param details - 検証済みの追加情報
 * @returns 参加者が存在し、置き換えたか
 */
async function setDetails(
    database: DatabaseOrTransaction,
    eventId: string,
    userId: string,
    details: ParticipantDetail[],
): Promise<boolean> {
    const updated = await database.update(attendances)
        // 更新日時は回答の更新として表示するため、変更しない
        .set({ details, updatedAt: sql`${attendances.updatedAt}` })
        .where(and(eq(attendances.eventId, eventId), eq(attendances.userId, userId)))
        .returning({ userId: attendances.userId });
    return updated.length > 0;
}


/**
 * 参加者を追加する。すでに参加者の場合は、追加情報のみを加える。
 *
 * @param groupId - グループID
 * @param eventId - イベントID
 * @param email - 参加者のメールアドレス
 * @param name - 参加者の名前（新規ユーザーの場合のみ使用）
 * @param details - 参加者の追加情報
 * @returns 追加した参加者のユーザーID
 */
export async function addMember(
    groupId: string,
    eventId: string,
    email: string,
    name?: string,
    details: ParticipantDetail[] = [],
): Promise<ActionResult<string>> {
    await requireEventManager(groupId, eventId);
    const parsed = z.object({ email: z.email(), name: z.string().min(1).optional() }).safeParse({ email, name });
    if (!parsed.success) return failure('メールアドレスが正しくありません');
    const parsedDetails = validateDetails(details);
    if (!parsedDetails.ok) return parsedDetails;

    const database = await getDatabase();
    const result = await database.transaction(async (tx): Promise<ActionResult<string>> => {
        const [event] = await tx
            .select({ registrationEndsAt: events.registrationEndsAt })
            .from(events)
            .where(eq(events.id, eventId));
        if (!event) throw new Error('Event not found');
        if (event.registrationEndsAt && event.registrationEndsAt < new Date()) {
            return failure('回答期限を過ぎています');
        }

        // 既存のユーザーは変更しない（RETURNINGで既存の行を返すため、更新日時も含めて元の値のまま更新する）
        const [user] = await tx.insert(users)
            .values({ email: parsed.data.email, name: parsed.data.name ?? parsed.data.email })
            .onConflictDoUpdate({ target: users.email, set: { updatedAt: sql`${users.updatedAt}` } })
            .returning({ id: users.id });

        const created = await tx.insert(attendances)
            .values({ eventId, userId: user.id, details: parsedDetails.data })
            .onConflictDoNothing()
            .returning({ userId: attendances.userId });
        if (created.length === 0 && parsedDetails.data.length > 0) {
            const [current] = await tx
                .select({ details: attendances.details })
                .from(attendances)
                .where(and(eq(attendances.eventId, eventId), eq(attendances.userId, user.id)))
                .for('update');
            const merged = mergeDetails(current.details, parsedDetails.data);
            if (!merged.ok) return merged;
            await setDetails(tx, eventId, user.id, merged.data);
        }

        return success(user.id);
    });
    if (result.ok) refresh();
    return result;
}


/**
 * イベントの参加者を、別のメールアドレスのユーザーに付け替える。
 *
 * メールアドレスはログインに使用され、ユーザーはイベント間で共有される。イベントの管理者が他人のアカウントを
 * 乗っ取れないよう、ユーザーのメールアドレスは書き換えず、このイベントの記録のみを変更後のユーザーに移す。
 *
 * @param tx - トランザクション
 * @param eventId - イベントID
 * @param userId - 現在の参加者のユーザーID
 * @param email - 変更後のメールアドレス
 * @returns 変更後の参加者のユーザーID
 */
async function changeMemberEmail(
    tx: Transaction,
    eventId: string,
    userId: string,
    email: string,
): Promise<ActionResult<string>> {
    const [current] = await tx
        .select({ name: users.name, email: users.email })
        .from(attendances)
        .innerJoin(users, eq(users.id, attendances.userId))
        .where(and(eq(attendances.eventId, eventId), eq(attendances.userId, userId)))
        .for('update', { of: attendances });
    if (!current) return failure('参加者が見つかりません');
    if (current.email.toLowerCase() === email.toLowerCase()) return success(userId);

    // 名前を指定せずに追加した参加者は、名前がメールアドレスになっている
    const isNameEmail = current.name.trim().toLowerCase() === current.email.toLowerCase();
    // 既存のユーザーは変更しない
    const [{ id: newUserId }] = await tx.insert(users)
        .values({ email, name: isNameEmail ? email : current.name })
        .onConflictDoUpdate({ target: users.email, set: { updatedAt: sql`${users.updatedAt}` } })
        .returning({ id: users.id });

    const isAttendee = await tx.$count(
        attendances,
        and(eq(attendances.eventId, eventId), eq(attendances.userId, newUserId)),
    ) > 0;
    if (isAttendee) return failure('このメールアドレスの参加者がすでに登録されています');

    // 回答の変更履歴は、外部キーの連鎖更新によって移る
    await tx.update(attendances)
        .set({
            userId: newUserId,
            // 変更前のアドレスに送信したメールのリンクを無効にする
            secret: cuid(),
            isMailOpened: false,
            deliveryFailedAt: null,
            deliveryError: null,
            updatedAt: sql`${attendances.updatedAt}`,
        })
        .where(and(eq(attendances.eventId, eventId), eq(attendances.userId, userId)));

    // 変更後のユーザーが以前に参加者だった場合は記録が残っているため、移す記録と重複するものを除く
    for (const table of [receptions, eventFees]) {
        const isMoved = and(eq(table.eventId, eventId), eq(table.visitorId, userId));
        if (await tx.$count(table, isMoved) === 0) continue;
        await tx.delete(table).where(and(eq(table.eventId, eventId), eq(table.visitorId, newUserId)));
        await tx.update(table).set({ visitorId: newUserId, updatedAt: sql`${table.updatedAt}` }).where(isMoved);
    }

    const responses = await tx
        .select({ surveyId: surveyResponses.surveyId })
        .from(surveyResponses)
        .innerJoin(surveys, eq(surveys.id, surveyResponses.surveyId))
        .where(and(eq(surveys.eventId, eventId), eq(surveyResponses.userId, userId)));
    if (responses.length > 0) {
        const isMovedSurvey = inArray(surveyResponses.surveyId, responses.map(({ surveyId }) => surveyId));
        await tx.delete(surveyResponses).where(and(isMovedSurvey, eq(surveyResponses.userId, newUserId)));
        await tx.update(surveyResponses)
            .set({ userId: newUserId, updatedAt: sql`${surveyResponses.updatedAt}` })
            .where(and(isMovedSurvey, eq(surveyResponses.userId, userId)));
    }

    return success(newUserId);
}


/**
 * 参加者のメールアドレスと追加情報を変更する。
 *
 * @param groupId - グループID
 * @param eventId - イベントID
 * @param userId - 参加者のユーザーID
 * @param input - 変更後のメールアドレスと追加情報（内容が空の項目は削除する）
 * @returns 変更後の参加者のユーザーID（メールアドレスを変更すると変わる）
 */
export async function updateMember(
    groupId: string,
    eventId: string,
    userId: string,
    input: { email: string; details: ParticipantDetail[] },
): Promise<ActionResult<string>> {
    await requireEventManager(groupId, eventId);
    const parsedEmail = emailSchema.safeParse(input.email);
    if (!parsedEmail.success) return failure('メールアドレスが正しくありません');
    const parsedDetails = validateDetails(input.details);
    if (!parsedDetails.ok) return parsedDetails;

    const database = await getDatabase();
    const result = await database.transaction(async (tx): Promise<ActionResult<string>> => {
        const changed = await changeMemberEmail(tx, eventId, userId, parsedEmail.data);
        if (changed.ok) await setDetails(tx, eventId, changed.data, parsedDetails.data);
        return changed;
    });
    if (result.ok) refresh();
    return result;
}


/**
 * 参加者を削除する。
 *
 * @param groupId - グループID
 * @param eventId - イベントID
 * @param userId - 削除する参加者のユーザーID
 */
export async function removeMember(groupId: string, eventId: string, userId: string): Promise<ActionResult> {
    await requireEventManager(groupId, eventId);
    const database = await getDatabase();
    const deleted = await database.delete(attendances)
        .where(and(eq(attendances.eventId, eventId), eq(attendances.userId, userId)))
        .returning({ userId: attendances.userId });
    if (deleted.length === 0) return failure('参加者が見つかりません');
    refresh();
    return success();
}


/**
 * インポート用のCSVを読み取り、有効な行を抽出する。
 *
 * @param form - CSVファイルと列指定を含むフォームデータ
 * @returns 有効な行と集計
 */
// eslint-disable-next-line sonarjs/cognitive-complexity
async function readImportRows(form: FormData): Promise<ActionResult<{
    rows: ParsedCsvRow[];
    dataRows: number;
    skipped: ImportSummary['skipped'];
}>> {
    const file = form.get('file');
    const nameColumnValue = form.get('nameColumn');
    const emailColumnValue = form.get('emailColumn');
    const hasHeaderValue = form.get('hasHeader');

    if (!(file instanceof File)) return failure('CSVファイルを指定してください');
    if (file.size === 0) return failure('空のファイルです');
    if (file.size > MAX_IMPORT_FILE_SIZE) return failure('ファイルサイズが大きすぎます (最大約1.5MB)');
    if (typeof emailColumnValue !== 'string' || !emailColumnValue.trim()) {
        return failure('メールアドレス列を指定してください');
    }

    const detailColumns = parseDetailColumns(form.get('detailColumns'));
    if (!detailColumns.ok) return detailColumns;

    const nameColumnRaw = typeof nameColumnValue === 'string' ? nameColumnValue : '';
    const hasHeader = hasHeaderValue === null ? true : String(hasHeaderValue).toLowerCase() !== 'false';

    let rows: string[][];
    try {
        rows = parseCsv(await file.text());
    } catch (e) {
        logger.error({ err: e }, 'Failed to parse CSV');
        return failure('CSVの形式が不正です');
    }

    if (rows.length === 0) return failure('CSVにデータがありません');
    if (rows.length > MAX_IMPORT_ROWS + 1) return failure(`行数が多すぎます（最大 ${MAX_IMPORT_ROWS} 行）`);

    const headerRow = hasHeader ? rows[0] : undefined;
    const emailIndex = resolveColumnIndex(emailColumnValue, headerRow);
    if (emailIndex === null) return failure('メールアドレス列を特定できませんでした');
    const nameIndex = nameColumnRaw ? resolveColumnIndex(nameColumnRaw, headerRow) : null;
    if (nameColumnRaw && nameIndex === null) return failure('名前列を特定できませんでした');

    const dataRows = hasHeader ? rows.slice(1) : rows;
    const skipped = { empty: 0, invalidEmail: 0, duplicate: 0 };
    const seen = new Set<string>();
    const parsedRows: ParsedCsvRow[] = [];

    for (const row of dataRows) {
        const email = (row[emailIndex] ?? '').trim();
        const name = nameIndex === null ? '' : (row[nameIndex] ?? '').trim();

        if (!email) {
            skipped.empty += 1;
        } else if (!emailSchema.safeParse(email).success) {
            skipped.invalidEmail += 1;
        } else if (seen.has(email.toLowerCase())) {
            skipped.duplicate += 1;
        } else {
            seen.add(email.toLowerCase());
            const details = validateDetails(
                detailColumns.data.map(({ index, label }) => ({ label, value: row[index] ?? '' })),
            );
            if (!details.ok) return failure(`${email} の行を取り込めません: ${details.message}`);
            parsedRows.push({ email, name: name || undefined, details: details.data });
        }
    }

    if (parsedRows.length === 0) return failure('有効な行がありませんでした');

    return success({ rows: parsedRows, dataRows: dataRows.length, skipped });
}


/**
 * CSVから参加者を一括追加する。招待メールが送信済みの場合は、追加した参加者にも送信する。
 * すでに参加者の場合は、追加情報のみを加える（CSVで空の項目は変更しない）。
 *
 * @param groupId - グループID
 * @param eventId - イベントID
 * @param form - CSVファイル（file）、名前列（nameColumn）、メール列（emailColumn）、ヘッダー有無（hasHeader）、追加情報の列（detailColumns）
 * @returns インポート結果の集計
 */
export async function importMembers(groupId: string, eventId: string, form: FormData): Promise<ActionResult<ImportSummary>> {
    await requireEventManager(groupId, eventId);
    const parsed = await readImportRows(form);
    if (!parsed.ok) return parsed;
    const { rows: parsedRows, dataRows, skipped } = parsed.data;

    const database = await getDatabase();
    const origin = process.env.NEXT_PUBLIC_APP_URL!;

    const event = await database.query.events.findFirst({
        where: eq(events.id, eventId),
        columns: { registrationEndsAt: true, allowVisitorListSharing: true },
        with: { eventMail: { columns: { title: true, content: true, custom: true } } },
    });
    if (!event) throw new Error('Event not found');
    if (event.registrationEndsAt && event.registrationEndsAt < new Date()) {
        return failure('回答期限を過ぎています');
    }

    const mailSent = event.eventMail
        ? (await database.$count(attendances, and(eq(attendances.eventId, eventId), isNotNull(attendances.attendance)))) > 0
        : false;

    // 参加者の登録のみをトランザクションで行い、メール送信はコミット後に行う
    const registration = await database.transaction(async (tx): Promise<ActionResult<{
        createdUsers: number;
        createdAttendances: number;
        updatedDetails: number;
        mailTargets: Array<{ userId: string; email: string; secret: string }>;
    }>> => {
        const existingUsers = await tx
            .select({ id: users.id, email: users.email, name: users.name })
            .from(users)
            .where(inArray(users.email, parsedRows.map((row) => row.email)));
        const userByEmail = new Map(existingUsers.map((user) => [user.email.toLowerCase(), user]));
        const existingAttendances = existingUsers.length > 0
            ? await tx
                .select({
                    userId: attendances.userId,
                    secret: attendances.secret,
                    attendance: attendances.attendance,
                    details: attendances.details,
                })
                .from(attendances)
                .where(and(eq(attendances.eventId, eventId), inArray(attendances.userId, existingUsers.map((user) => user.id))))
                .for('update')
            : [];
        const attendanceByUserId = new Map(existingAttendances.map((attendance) => [attendance.userId, attendance]));

        // 一部の行だけが取り込まれないよう、書き込む前にすべての行を確認する
        const detailUpdates: Array<{ userId: string; details: ParticipantDetail[] }> = [];
        for (const row of parsedRows) {
            const current = attendanceByUserId.get(userByEmail.get(row.email.toLowerCase())?.id ?? '');
            if (!current || row.details.length === 0) continue;
            const merged = mergeDetails(current.details, row.details);
            if (!merged.ok) return failure(`${row.email} の行を取り込めません: ${merged.message}`);
            detailUpdates.push({ userId: current.userId, details: merged.data });
        }
        for (const { userId, details } of detailUpdates) await setDetails(tx, eventId, userId, details);

        let createdUsers = 0;
        let createdAttendances = 0;
        const mailTargets: Array<{ userId: string; email: string; secret: string }> = [];

        for (const row of parsedRows) {
            let user = userByEmail.get(row.email.toLowerCase());
            if (!user) {
                [user] = await tx.insert(users)
                    .values({ email: row.email, name: row.name ?? row.email })
                    .returning({ id: users.id, email: users.email, name: users.name });
                userByEmail.set(row.email.toLowerCase(), user);
                createdUsers += 1;
            }

            let attendance = attendanceByUserId.get(user.id);
            if (!attendance) {
                [attendance] = await tx.insert(attendances)
                    .values({ eventId, userId: user.id, details: row.details })
                    .returning({
                        userId: attendances.userId,
                        secret: attendances.secret,
                        attendance: attendances.attendance,
                        details: attendances.details,
                    });
                attendanceByUserId.set(user.id, attendance);
                createdAttendances += 1;
            }

            // 招待メールを未送信の参加者のみに送る（回答済みの参加者の回答を上書きしない）
            if (mailSent && attendance.attendance === null) {
                mailTargets.push({ userId: user.id, email: user.email, secret: attendance.secret });
            }
        }

        return success({ createdUsers, createdAttendances, updatedDetails: detailUpdates.length, mailTargets });
    });
    if (!registration.ok) return registration;
    const { createdUsers, createdAttendances, updatedDetails, mailTargets } = registration.data;

    let mailed = 0;
    let mailFailed = 0;
    let mailUndeliverable = 0;

    if (event.eventMail && mailTargets.length > 0) {
        const eventMail = event.eventMail;
        const customHtml = (eventMail.custom as { html?: string | null } | null)?.html ?? null;
        const jobs = mailTargets.map((target) => ({
            key: target.userId,
            message: {
                to: target.email,
                subject: eventMail.title,
                ...buildInvitationMail({
                    origin,
                    groupId,
                    eventId,
                    token: target.secret,
                    content: eventMail.content || '',
                    customHtml,
                    allowVisitorListSharing: event.allowVisitorListSharing,
                }),
            },
        }));

        const sender = await getEventMailSender(database, eventId);
        const result = await sendMails(sender, jobs).finally(() => sender.close());

        if (result.sent.length > 0) {
            await database.update(attendances)
                .set({ attendance: AttendanceType.UNANSWERED })
                .where(and(
                    eq(attendances.eventId, eventId),
                    inArray(attendances.userId, result.sent),
                    isNull(attendances.attendance),
                ));
        }
        mailed = result.sent.length;
        mailFailed = result.failed.length;
        mailUndeliverable = await recordDeliveryResults(eventId, result);
    }

    refresh();
    return success<ImportSummary>({
        dataRows,
        validRows: parsedRows.length,
        processed: parsedRows.length,
        createdUsers,
        createdAttendances,
        updatedDetails,
        mailed,
        mailFailed,
        mailUndeliverable,
        skipped,
        mailSent,
    });
}


/** 出欠回答の変更履歴 */
export type AttendanceHistoryItem = {
    attendance: AttendanceStatus | null;
    comment: string | null;
    source: string;
    createdAt: string;
};


/**
 * 参加者の出欠回答の変更履歴を取得する（新しい順）。
 *
 * @param groupId - グループID
 * @param eventId - イベントID
 * @param userId - 参加者のユーザーID
 * @returns 変更履歴
 */
export async function getAttendanceHistory(
    groupId: string,
    eventId: string,
    userId: string,
): Promise<AttendanceHistoryItem[]> {
    await requireEventRole(groupId, eventId, ATTENDANCE_VIEW_ROLES);
    const database = await getDatabase();
    const histories = await database
        .select({
            attendance: attendanceHistories.attendance,
            comment: attendanceHistories.comment,
            source: attendanceHistories.source,
            createdAt: attendanceHistories.createdAt,
        })
        .from(attendanceHistories)
        .where(and(eq(attendanceHistories.eventId, eventId), eq(attendanceHistories.userId, userId)))
        .orderBy(desc(attendanceHistories.createdAt));
    return histories.map((history) => ({ ...history, createdAt: history.createdAt.toISOString() }));
}
