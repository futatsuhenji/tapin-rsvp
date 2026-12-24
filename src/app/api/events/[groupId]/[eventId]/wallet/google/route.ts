// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import { NextResponse } from 'next/server';

import { getJwtFromCookieStore } from '@/utils/auth';
import { buildGoogleWalletSaveUrl, getGoogleWalletConfig } from '@/utils/googleWallet';
import { getReceptionPass } from '@/utils/receptionPass';

import type { NextRequest } from 'next/server';


// ログイン中の参加者の受付用QRコードを、Google ウォレットに追加する画面へ移動する。
export async function GET(
    _request: NextRequest,
    { params }: { params: Promise<{ groupId: string; eventId: string }> },
) {
    const { groupId, eventId } = await params;

    const jwt = await getJwtFromCookieStore();
    if (!jwt) return NextResponse.json({ message: 'Unauthorized' }, { status: 401 });

    const pass = await getReceptionPass(groupId, eventId, jwt.user.id);
    if (!pass) return NextResponse.json({ message: 'Attendance not found' }, { status: 404 });

    const config = await getGoogleWalletConfig();
    if (!config) return NextResponse.json({ message: 'Google Wallet is not configured' }, { status: 404 });

    return new Response(null, {
        status: 302,
        headers: {
            Location: await buildGoogleWalletSaveUrl(config, pass),
            'Cache-Control': 'private, no-store',
        },
    });
}
