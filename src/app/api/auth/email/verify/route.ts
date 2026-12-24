// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import { sql } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { z } from 'zod';

import { users } from '@/db/schema';
import { getDatabase } from '@/lib/database';
import { logger } from '@/lib/logger';
import { sanitizeRedirectPath, setSessionCookie, validateEmailVerificationToken } from '@/utils/auth';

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
        const database = await getDatabase();
        const email = await validateEmailVerificationToken(token);
        const defaultName = email.split('@', 1)[0] || 'ユーザー';
        // 既存のユーザーは変更しない（RETURNINGで既存の行を返すため、更新日時も含めて元の値のまま更新する）
        [user] = await database.insert(users)
            .values({ email, name: defaultName })
            .onConflictDoUpdate({ target: users.email, set: { updatedAt: sql`${users.updatedAt}` } })
            .returning({ id: users.id, email: users.email });
    } catch (e) {
        logger.error({ err: e }, 'Failed to verify email address');
        return NextResponse.json({ message: 'Invalid or expired token' }, { status: 400 });
    }

    await setSessionCookie({ id: user.id, email: user.email });
    return new NextResponse(null, { status: 302, headers: { Location: sanitizeRedirectPath(redirectUrl) } });
}
