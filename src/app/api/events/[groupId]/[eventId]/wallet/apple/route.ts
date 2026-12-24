// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import { NextResponse } from 'next/server';

import { buildApplePass, getAppleWalletConfig } from '@/utils/appleWallet';
import { getJwtFromCookieStore } from '@/utils/auth';
import { getReceptionPass } from '@/utils/receptionPass';

import type { NextRequest } from 'next/server';


// ログイン中の参加者の受付用QRコードを、Apple ウォレットのパス（.pkpass）として返す。
export async function GET(
    _request: NextRequest,
    { params }: { params: Promise<{ groupId: string; eventId: string }> },
) {
    const { groupId, eventId } = await params;

    const jwt = await getJwtFromCookieStore();
    if (!jwt) return NextResponse.json({ message: 'Unauthorized' }, { status: 401 });

    const pass = await getReceptionPass(groupId, eventId, jwt.user.id);
    if (!pass) return NextResponse.json({ message: 'Attendance not found' }, { status: 404 });

    const config = await getAppleWalletConfig();
    if (!config) return NextResponse.json({ message: 'Apple Wallet is not configured' }, { status: 404 });

    return new Response(await buildApplePass(config, pass), {
        status: 200,
        headers: {
            'Content-Type': 'application/vnd.apple.pkpass',
            'Content-Disposition': 'attachment; filename="reception.pkpass"',
            'Cache-Control': 'private, no-store',
        },
    });
}
