// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import { redirect } from 'next/navigation';

import { getJwtFromCookieStore } from '@/utils/auth';
import { buildGmailResultPath } from '@/utils/gmailConnectResult';
import { completeGmailAuthorization } from '@/utils/gmailConnection';
import { buildLoginPath } from '@/utils/loginPath';

import type { NextRequest } from 'next/server';


// `/api/auth/google/callback` から移動してくるため、Server ActionではなくRoute Handlerとして提供する。
export async function GET(request: NextRequest) {
    const jwt = await getJwtFromCookieStore();
    if (!jwt) redirect(buildLoginPath('/settings'));

    const { searchParams } = request.nextUrl;
    const { result, redirectPath } = await completeGmailAuthorization(jwt, {
        state: searchParams.get('state'),
        code: searchParams.get('code'),
        error: searchParams.get('error'),
    });
    redirect(buildGmailResultPath(redirectPath ?? '/settings', result));
}
