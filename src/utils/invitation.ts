// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-FileCopyrightText: 2026 iise2xqyz <iise2xqyz@gmail.com>
// SPDX-License-Identifier: AGPL-3.0-only

import 'server-only';

import type { PrismaClient } from '@/generated/prisma/client';
import type { TransactionClient } from '@/lib/prisma';


/**
 * 招待メールが全参加者に送信済みか確認する。
 *
 * @param prisma - Prismaクライアントまたはトランザクションクライアント
 * @param eventId - イベントID
 * @returns 未送信の参加者がいなければ true
 */
export async function isInvitationSent(prisma: PrismaClient | TransactionClient, eventId: string): Promise<boolean> {
    return !(await prisma.attendance.findFirst({ where: { eventId, attendance: null }, select: { userId: true } }));
}
