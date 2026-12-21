// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use server';

import { z } from 'zod';

import { AttendanceType } from '@/generated/prisma/enums';
import { getPrismaClient } from '@/lib/prisma';
import { failure, requireEventManager, success } from '@/utils/action';
import { buildAttendanceLink } from '@/utils/attendance';
import { parseCsv, resolveColumnIndex } from '@/utils/csv';
import { getEventMailSender, textToHtml } from '@/utils/eventMail';
import { recordDeliveryResults, sendMails } from '@/utils/mailSender';
import { getVisitorListSharingNotice } from '@/utils/visitorListSharing';

import type { ActionResult } from '@/utils/action';


export type AttendanceStatus = AttendanceType;

export type Attendee = {
    id: string;
    name: string;
    email: string;
    status: AttendanceStatus;
    isMailOpened: boolean;
    comment: string | null;
    updatedAt: string;
    /** メールが不達となった日時（不達でなければ null） */
    deliveryFailedAt: string | null;
    /** 不達時に送信先サーバーから返されたエラー */
    deliveryError: string | null;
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
    await requireEventManager(groupId, eventId);
    const prisma = await getPrismaClient();
    const event = await prisma.event.findUniqueOrThrow({
        where: { id: eventId },
        select: {
            name: true,
            description: true,
            place: true,
            mapUrl: true,
            startsAt: true,
            endsAt: true,
            registrationEndsAt: true,
            eventMail: { select: { updatedAt: true } },
            attendances: {
                select: {
                    attendance: true,
                    comment: true,
                    updatedAt: true,
                    isMailOpened: true,
                    deliveryFailedAt: true,
                    deliveryError: true,
                    user: { select: { id: true, name: true, email: true } },
                },
                orderBy: { updatedAt: 'desc' },
            },
        },
    });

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
            ...attendance.user,
            status,
            isMailOpened: attendance.isMailOpened,
            comment: attendance.comment,
            updatedAt: attendance.updatedAt.toISOString(),
            deliveryFailedAt: attendance.deliveryFailedAt?.toISOString() ?? null,
            deliveryError: attendance.deliveryError,
        };
    });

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
    const prisma = await getPrismaClient();
    const event = await prisma.event.findUniqueOrThrow({
        where: { id: eventId },
        select: {
            attendances: { select: { userId: true } },
            feeReceipts: { select: { visitorId: true, amount: true, receipted: true } },
        },
    });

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
    await requireEventManager(groupId, eventId);
    return await buildFeeData(eventId);
}


/**
 * 標準会費を全参加者に適用する。
 *
 * @param groupId - グループID
 * @param eventId - イベントID
 * @param amount - 標準会費（円）
 * @returns 適用後の会費の設定状況
 */
export async function applyStandardFee(groupId: string, eventId: string, amount: number): Promise<ActionResult<FeeData>> {
    await requireEventManager(groupId, eventId);
    const parsed = z.number().int().nonnegative().safeParse(amount);
    if (!parsed.success) return failure('0以上の数値を入力してください');

    const prisma = await getPrismaClient();
    await prisma.$transaction(async (tx) => {
        const attendees = await tx.attendance.findMany({ where: { eventId }, select: { userId: true } });

        for (const attendee of attendees) {
            const where = { eventId_visitorId: { eventId, visitorId: attendee.userId } };
            const existing = await tx.eventFee.findUnique({ where, select: { receipted: true } });
            const receipted = existing ? Math.min(existing.receipted, parsed.data) : 0;

            await tx.eventFee.upsert({
                where,
                create: { eventId, visitorId: attendee.userId, amount: parsed.data, receipted },
                update: { amount: parsed.data, receipted },
            });
        }
    });

    return success(await buildFeeData(eventId));
}


/**
 * 参加者を追加する。
 *
 * @param groupId - グループID
 * @param eventId - イベントID
 * @param email - 参加者のメールアドレス
 * @param name - 参加者の名前（新規ユーザーの場合のみ使用）
 * @returns 追加した参加者のユーザーID
 */
export async function addMember(
    groupId: string,
    eventId: string,
    email: string,
    name?: string,
): Promise<ActionResult<string>> {
    await requireEventManager(groupId, eventId);
    const parsed = z.object({ email: z.email(), name: z.string().min(1).optional() }).safeParse({ email, name });
    if (!parsed.success) return failure('メールアドレスが正しくありません');

    const prisma = await getPrismaClient();
    return await prisma.$transaction(async (tx) => {
        const event = await tx.event.findUniqueOrThrow({ where: { id: eventId }, select: { registrationEndsAt: true } });
        if (event.registrationEndsAt && event.registrationEndsAt < new Date()) {
            return failure('回答期限を過ぎています');
        }

        const user = await tx.user.upsert({
            where: { email: parsed.data.email },
            update: {},
            create: { email: parsed.data.email, name: parsed.data.name ?? parsed.data.email },
            select: { id: true },
        });

        await tx.attendance.upsert({
            where: { eventId_userId: { eventId, userId: user.id } },
            create: { eventId, userId: user.id },
            update: {},
        });

        return success(user.id);
    });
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
    const prisma = await getPrismaClient();
    const result = await prisma.attendance.deleteMany({ where: { eventId, userId } });
    if (result.count === 0) return failure('参加者が見つかりません');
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

    const nameColumnRaw = typeof nameColumnValue === 'string' ? nameColumnValue : '';
    const hasHeader = hasHeaderValue === null ? true : String(hasHeaderValue).toLowerCase() !== 'false';

    let rows: string[][];
    try {
        rows = parseCsv(await file.text());
    } catch (e) {
        console.error('Failed to parse CSV', e);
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
            parsedRows.push({ email, name: name || undefined });
        }
    }

    if (parsedRows.length === 0) return failure('有効な行がありませんでした');

    return success({ rows: parsedRows, dataRows: dataRows.length, skipped });
}


/**
 * CSVから参加者を一括追加する。招待メールが送信済みの場合は、追加した参加者にも送信する。
 *
 * @param groupId - グループID
 * @param eventId - イベントID
 * @param form - CSVファイル（file）、名前列（nameColumn）、メール列（emailColumn）、ヘッダー有無（hasHeader）
 * @returns インポート結果の集計
 */
export async function importMembers(groupId: string, eventId: string, form: FormData): Promise<ActionResult<ImportSummary>> {
    await requireEventManager(groupId, eventId);
    const parsed = await readImportRows(form);
    if (!parsed.ok) return parsed;
    const { rows: parsedRows, dataRows, skipped } = parsed.data;

    const prisma = await getPrismaClient();
    const origin = process.env.NEXT_PUBLIC_APP_URL!;

    const event = await prisma.event.findUniqueOrThrow({
        where: { id: eventId },
        select: {
            registrationEndsAt: true,
            allowVisitorListSharing: true,
            eventMail: { select: { title: true, content: true } },
        },
    });
    if (event.registrationEndsAt && event.registrationEndsAt < new Date()) {
        return failure('回答期限を過ぎています');
    }

    const sharingNotice = getVisitorListSharingNotice(event.allowVisitorListSharing);

    const mailSent = event.eventMail
        ? (await prisma.attendance.count({ where: { eventId, attendance: { not: null } } })) > 0
        : false;

    // 参加者の登録のみをトランザクションで行い、メール送信はコミット後に行う
    const registration = await prisma.$transaction(async (tx) => {
        const existingUsers = await tx.user.findMany({
            where: { email: { in: parsedRows.map((row) => row.email) } },
            select: { id: true, email: true, name: true },
        });
        const userByEmail = new Map(existingUsers.map((user) => [user.email.toLowerCase(), user]));
        const existingAttendances = await tx.attendance.findMany({
            where: { eventId, userId: { in: existingUsers.map((user) => user.id) } },
            select: { userId: true, secret: true, attendance: true },
        });
        const attendanceByUserId = new Map(existingAttendances.map((attendance) => [attendance.userId, attendance]));

        let createdUsers = 0;
        let createdAttendances = 0;
        const mailTargets: Array<{ userId: string; email: string; secret: string }> = [];

        for (const row of parsedRows) {
            let user = userByEmail.get(row.email.toLowerCase());
            if (!user) {
                user = await tx.user.create({
                    data: { email: row.email, name: row.name ?? row.email },
                    select: { id: true, email: true, name: true },
                });
                userByEmail.set(row.email.toLowerCase(), user);
                createdUsers += 1;
            }

            let attendance = attendanceByUserId.get(user.id);
            if (!attendance) {
                attendance = await tx.attendance.create({
                    data: { eventId, userId: user.id },
                    select: { userId: true, secret: true, attendance: true },
                });
                attendanceByUserId.set(user.id, attendance);
                createdAttendances += 1;
            }

            // 招待メールを未送信の参加者のみに送る（回答済みの参加者の回答を上書きしない）
            if (mailSent && attendance.attendance === null) {
                mailTargets.push({ userId: user.id, email: user.email, secret: attendance.secret });
            }
        }

        return { createdUsers, createdAttendances, mailTargets };
    });

    let mailed = 0;
    let mailFailed = 0;
    let mailUndeliverable = 0;

    if (event.eventMail && registration.mailTargets.length > 0) {
        const eventMail = event.eventMail;
        const button = (label: string, href: string, color: string) =>
            `<a href="${href}" style="display:inline-block;padding:10px 16px;border-radius:8px;background:${color};color:#fff;text-decoration:none;font-weight:600;">${label}</a>`;

        const jobs = registration.mailTargets.map((target) => {
            const attendLink = buildAttendanceLink({ origin, groupId, eventId, token: target.secret, action: 'attend' });
            const absenceLink = buildAttendanceLink({ origin, groupId, eventId, token: target.secret, action: 'absence' });

            const html = `
                <div style="font-size:14px;line-height:1.6;">
                    ${textToHtml(eventMail.content || '')}
                    ${sharingNotice.html}
                    <div style="margin-top:16px;display:flex;gap:12px;align-items:center;">
                        ${button('出席', attendLink, '#2563eb')}
                        ${button('欠席', absenceLink, '#dc2626')}
                    </div>
                </div>
            `;
            return {
                key: target.userId,
                message: {
                    to: target.email,
                    subject: eventMail.title,
                    html: `<!DOCTYPE html><html lang="ja"><body>${html}</body></html>`,
                    text: `${eventMail.content || ''}${sharingNotice.text}\n\n出席: ${attendLink}\n欠席: ${absenceLink}`,
                },
            };
        });

        const sender = await getEventMailSender(prisma, eventId);
        const result = await sendMails(sender, jobs).finally(() => sender.close());

        if (result.sent.length > 0) {
            await prisma.attendance.updateMany({
                where: { eventId, userId: { in: result.sent }, attendance: null },
                data: { attendance: AttendanceType.UNANSWERED },
            });
        }
        mailed = result.sent.length;
        mailFailed = result.failed.length;
        mailUndeliverable = await recordDeliveryResults(eventId, result);
    }

    return success<ImportSummary>({
        dataRows,
        validRows: parsedRows.length,
        processed: parsedRows.length,
        createdUsers: registration.createdUsers,
        createdAttendances: registration.createdAttendances,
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
    await requireEventManager(groupId, eventId);
    const prisma = await getPrismaClient();
    const histories = await prisma.attendanceHistory.findMany({
        where: { eventId, userId },
        select: { attendance: true, comment: true, source: true, createdAt: true },
        orderBy: { createdAt: 'desc' },
    });
    return histories.map((history) => ({ ...history, createdAt: history.createdAt.toISOString() }));
}
