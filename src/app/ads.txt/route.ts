// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import { ADSENSE } from '@/utils/adsense';

/** AdSenseの広告枠の販売者を示す ads.txt を返す */
export function GET() {
    if (!ADSENSE) return new Response('Not Found', { status: 404 });
    const publisherId = ADSENSE.clientId.replace(/^ca-/, '');
    // 末尾の値は、Googleの認証局ID（全サイト共通）
    return new Response(`google.com, ${publisherId}, DIRECT, f08c47fec0942fa0\n`, {
        headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    });
}
