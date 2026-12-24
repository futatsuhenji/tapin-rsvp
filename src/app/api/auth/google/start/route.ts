// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import { redirect } from 'next/navigation';

import { getJwtFromCookieStore, sanitizeRedirectPath } from '@/utils/auth';
import { buildGmailResultPath } from '@/utils/gmailConnectResult';
import { isGmailEnabled, startGmailAuthorization } from '@/utils/gmailConnection';
import { buildLoginPath } from '@/utils/loginPath';

import type { NextRequest } from 'next/server';


// Googleの認可画面へ移動するため、Server ActionではなくRoute Handlerとして提供する。
// 連携後は、`redirectUrl` で指定したサイト内のパスに、結果（`gmail` パラメーター）を付けて戻る。
export async function GET(request: NextRequest) {
    const redirectPath = sanitizeRedirectPath(request.nextUrl.searchParams.get('redirectUrl'), '/settings');
    const jwt = await getJwtFromCookieStore();
    if (!jwt) redirect(buildLoginPath(redirectPath));
    if (!(await isGmailEnabled())) redirect(buildGmailResultPath(redirectPath, 'unavailable'));
    redirect(await startGmailAuthorization(jwt, redirectPath));
}
