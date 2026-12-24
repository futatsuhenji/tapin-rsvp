// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import 'server-only';

import { cache } from 'react';

import { headers } from 'next/headers';
import { notFound, redirect } from 'next/navigation';

import { eq } from 'drizzle-orm';

import { events } from '@/db/schema';
import { getDatabase } from '@/lib/database';
import { getJwtFromCookieStore } from '@/utils/auth';
import { buildLoginPath } from '@/utils/loginPath';
import { getEventRole, hasEventAccessPermission, hasEventManagementPermission } from '@/utils/permission';

import type { AdministratorRole } from '@/db/enums';


/**
 * Server Actionの実行結果。
 *
 * 本番環境ではServer Actionで投げた例外のメッセージがクライアントに伝わらないため、
 * 利用者に表示するエラーメッセージは戻り値で返す。
 */
export type ActionResult<T = undefined> =
    | { ok: true; data: T }
    | { ok: false; message: string };


/**
 * 成功結果を生成する。
 *
 * @param data - 返却するデータ
 * @returns 成功結果
 */
export function success(): ActionResult;
export function success<T>(data: T): ActionResult<T>;
export function success<T>(data?: T): ActionResult<T | undefined> {
    return { ok: true, data };
}


/**
 * 失敗結果を生成する。
 *
 * @param message - 利用者に表示するエラーメッセージ
 * @returns 失敗結果
 */
export function failure(message: string): { ok: false; message: string } {
    return { ok: false, message };
}


/**
 * ログイン中のユーザーを取得する。未ログインの場合はログインページへリダイレクトする。
 *
 * @returns ログイン中のユーザー
 */
export async function requireUser(): Promise<{ id: string; email: string }> {
    const jwt = await getJwtFromCookieStore();
    if (!jwt) {
        // Server Actionの呼び出し元ページを、ログイン後の戻り先にする
        const requestHeaders = await headers();
        const referer = requestHeaders.get('referer');
        const source = referer ? URL.parse(referer) : null;
        redirect(source ? buildLoginPath(`${source.pathname}${source.search}`) : '/login');
    }
    return jwt.user;
}


/**
 * イベントがグループに属していることを確認する。存在しない場合は404とする。
 *
 * @param groupId - グループID
 * @param eventId - イベントID
 */
async function requireEventInGroup(groupId: string, eventId: string): Promise<void> {
    const database = await getDatabase();
    const [event] = await database.select({ groupId: events.groupId }).from(events).where(eq(events.id, eventId));
    if (!event || event.groupId !== groupId) notFound();
}


/**
 * イベントへのアクセス権を確認する。権限がない場合はマイページへリダイレクトする。
 *
 * @param groupId - グループID
 * @param eventId - イベントID
 * @returns ログイン中のユーザー
 */
export async function requireEventAccess(groupId: string, eventId: string): Promise<{ id: string; email: string }> {
    const user = await requireUser();
    await requireEventInGroup(groupId, eventId);
    if (!(await hasEventAccessPermission(user.id, eventId))) redirect('/mypage');
    return user;
}


/**
 * イベントの管理権限を確認する。権限がない場合はマイページへリダイレクトする。
 *
 * 許可するのは、すべての操作ができる「管理者」のみ。受付担当・閲覧者にも許可する場合は `requireEventRole` を使用する。
 * ページの描画中に複数のデータを取得しても確認は1度で済むよう、結果を描画ごとにキャッシュする。
 *
 * @param groupId - グループID
 * @param eventId - イベントID
 * @returns ログイン中のユーザー
 */
export const requireEventManager = cache(async (
    groupId: string,
    eventId: string,
): Promise<{ id: string; email: string }> => {
    const user = await requireUser();
    await requireEventInGroup(groupId, eventId);
    if (!(await hasEventManagementPermission(user.id, eventId))) redirect('/mypage');
    return user;
});


/** ログイン中のユーザーとイベントでの役割を取得する（結果は描画ごとにキャッシュする） */
const getUserWithEventRole = cache(async (
    groupId: string,
    eventId: string,
): Promise<{ id: string; email: string; role: AdministratorRole | null }> => {
    const user = await requireUser();
    await requireEventInGroup(groupId, eventId);
    return { ...user, role: await getEventRole(user.id, eventId) };
});


/**
 * イベントでの役割が、指定した役割のいずれかであることを確認する。異なる場合はマイページへリダイレクトする。
 *
 * @param groupId - グループID
 * @param eventId - イベントID
 * @param allowedRoles - 許可する役割
 * @returns ログイン中のユーザーと、イベントでの役割
 */
export async function requireEventRole(
    groupId: string,
    eventId: string,
    allowedRoles: readonly AdministratorRole[],
): Promise<{ id: string; email: string; role: AdministratorRole }> {
    const { role, ...user } = await getUserWithEventRole(groupId, eventId);
    if (!role || !allowedRoles.includes(role)) redirect('/mypage');
    return { ...user, role };
}
