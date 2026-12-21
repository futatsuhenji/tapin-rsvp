// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-FileCopyrightText: 2026 Yu Yokoyama <25w6105e@shinshu-u.ac.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import { NextResponse } from 'next/server';

import { getJwtFromCookieStore } from '@/utils/auth';

import type { NextRequest } from 'next/server';


export async function proxy(request: NextRequest) {
    // If already authenticated, the login page is unnecessary.
    if (request.nextUrl.pathname === '/login' && await getJwtFromCookieStore()) {
        return NextResponse.redirect(new URL('/mypage', request.url));
    }
    return NextResponse.next();
}


export const config = {
    matcher: [
        '/login',
    ],
};
