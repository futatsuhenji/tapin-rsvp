// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use server';

import { refresh } from 'next/cache';

import { failure, requireUser, success } from '@/utils/action';
import { getGmailConnection, isGmailEnabled, removeGmailConnection } from '@/utils/gmailConnection';

import type { ActionResult } from '@/utils/action';
import type { GmailConnection } from '@/utils/gmailConnection';


/**
 * ログイン中のユーザーのGmail連携の状態を取得する。
 *
 * @returns Gmail連携を利用できるかと、連携の状態（連携していない場合は `null`）
 */
export async function getMyGmailConnection(): Promise<{ enabled: boolean; connection: GmailConnection | null }> {
    const user = await requireUser();
    return { enabled: await isGmailEnabled(), connection: await getGmailConnection(user.id) };
}


/**
 * ログイン中のユーザーのGmail連携を解除する。
 *
 * @returns Google側でも許可を取り消せたか。取り消せなかった場合は、Googleアカウントの設定から削除するよう案内する
 */
export async function disconnectGmail(): Promise<ActionResult<{ revoked: boolean }>> {
    const user = await requireUser();
    const removed = await removeGmailConnection(user.id);
    if (!removed) return failure('Gmailを連携していません');
    refresh();
    return success(removed);
}
