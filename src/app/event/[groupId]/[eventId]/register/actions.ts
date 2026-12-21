// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use server';

import { eq } from 'drizzle-orm';
import { z } from 'zod';

import { events } from '@/db/schema';
import { getDatabase } from '@/lib/database';
import { failure, success } from '@/utils/action';
import { issueRegistrationToken } from '@/utils/registration';

import type { ActionResult } from '@/utils/action';


/**
 * イベントへの参加を仮登録し、仮登録トークンを発行する。
 *
 * @param groupId - グループID
 * @param eventId - イベントID
 * @param email - 参加者のメールアドレス
 * @param name - 参加者の名前
 * @returns 仮登録トークン
 */
export async function requestRegistration(
    groupId: string,
    eventId: string,
    email: string,
    name: string,
): Promise<ActionResult<string>> {
    const parsed = z.object({
        email: z.email(),
        name: z.string().trim().min(1).max(120),
    }).safeParse({ email, name });
    if (!parsed.success) return failure('名前とメールアドレスを正しく入力してください。');

    const database = await getDatabase();
    const [event] = await database.select({ groupId: events.groupId }).from(events).where(eq(events.id, eventId));
    if (!event || event.groupId !== groupId) return failure('イベントが見つかりませんでした。');

    return success(await issueRegistrationToken({ groupId, eventId, ...parsed.data }));
}
