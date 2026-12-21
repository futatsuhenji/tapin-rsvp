// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import { NextResponse } from 'next/server';
import { z } from 'zod';

import { getPrismaClient } from '@/lib/prisma';
import { issueJwt, validateEmailVerificationToken } from '@/utils/auth';

import type { NextRequest } from 'next/server';


// メール内のリンクから開かれるため、Server ActionではなくRoute Handlerとして提供する。
export async function GET(request: NextRequest) {
    const parsed = z.object({ token: z.string(), redirectUrl: z.string().optional() })
        .safeParse(Object.fromEntries(request.nextUrl.searchParams));
    if (!parsed.success) {
        return NextResponse.json({ message: 'Invalid parameters' }, { status: 400 });
    }
    const { token, redirectUrl } = parsed.data;

    let user;
    try {
        const prisma = await getPrismaClient();
        const email = await validateEmailVerificationToken(token);
        const defaultName = email.split('@')[0] || 'ユーザー';
        user = await prisma.user.upsert({
            where: { email },
            update: {},
            create: { email, name: defaultName },
            select: { id: true, email: true },
        });
    } catch (e) {
        console.error(e);
        return NextResponse.json({ message: 'Invalid or expired token' }, { status: 400 });
    }

    const [jwt, payload] = await issueJwt({ id: user.id, email: user.email });
    const response = new NextResponse(null, { status: 302, headers: { Location: redirectUrl ?? '/mypage' } });
    response.cookies.set('auth_token', jwt, {
        expires: new Date(payload.exp! * 1000),
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'strict',
        priority: 'high',
    });
    return response;
}
