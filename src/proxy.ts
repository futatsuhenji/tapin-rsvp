// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-FileCopyrightText: 2026 Yu Yokoyama <25w6105e@shinshu-u.ac.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import { NextResponse } from 'next/server';

import { getJwtFromCookieStore } from '@/utils/auth';
import { buildLoginPath } from '@/utils/loginPath';

import type { NextRequest } from 'next/server';


export async function proxy(request: NextRequest) {
    const { pathname, search } = request.nextUrl;
    const isAuthenticated = Boolean(await getJwtFromCookieStore());
    if (pathname === '/login') {
        // If already authenticated, the login page is unnecessary.
        return isAuthenticated ? NextResponse.redirect(new URL('/mypage', request.url)) : NextResponse.next();
    }
    // ログインが必要なページは、ログイン後に元のページへ戻れるようにしてログインページへ移動する。
    // Server Action（POST）はリダイレクトせず、各処理の権限確認に任せる。
    if (!isAuthenticated && (request.method === 'GET' || request.method === 'HEAD')) {
        return NextResponse.redirect(new URL(buildLoginPath(`${pathname}${search}`), request.url));
    }
    return NextResponse.next();
}


// 出欠登録用トークンでも利用するイベントページなど、ログインが不要なページは含めない
export const config = {
    matcher: [
        '/login',
        '/mypage',
        '/settings',
        '/group/:path*',
        '/event/:groupId',
        '/event/:groupId/:eventId/attendees',
        '/event/:groupId/:eventId/manage/:path*',
    ],
};
