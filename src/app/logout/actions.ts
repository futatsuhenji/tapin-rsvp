// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use server';

import { cookies } from 'next/headers';

import { logger } from '@/lib/logger';
import { revokeJwt, verifyJwt } from '@/utils/auth';


/**
 * ログアウトする。Cookieを削除し、サーバー側でもJWTを失効させる。
 */
export async function logout(): Promise<void> {
    const cookieStore = await cookies();
    const token = cookieStore.get('auth_token')?.value;
    if (token) {
        try {
            // Cookieを削除するだけでは漏洩したトークンが有効期限まで使えてしまうため、サーバー側でも失効させる
            const payload = await verifyJwt(token);
            await revokeJwt(token, payload);
        } catch (e) {
            // 期限切れ・失効済みなど既に無効なトークンであれば、失効処理は不要
            logger.warn({ err: e }, 'Skipped revoking invalid JWT on logout');
        }
    }
    cookieStore.delete('auth_token');
}
