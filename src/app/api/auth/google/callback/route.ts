// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import type { NextRequest } from 'next/server';


// Googleの認可画面から戻るリダイレクトURI。
// ログインセッションのCookieは `SameSite=Strict` のため、外部サイトからの移動では送信されない。
// 同じサイト内からの移動にするため、受け取った値をそのまま `/api/auth/google/complete` へ渡すページを返す。
export async function GET(request: NextRequest) {
    const parameters = new URLSearchParams();
    for (const name of ['state', 'code', 'error']) {
        const value = request.nextUrl.searchParams.get(name);
        if (value) parameters.set(name, value);
    }
    // URLSearchParams は `"` や `<` をパーセントエンコードするため、残る `&` だけをエスケープする
    const url = `/api/auth/google/complete?${parameters}`.replaceAll('&', '&amp;');
    return new Response(
        '<!DOCTYPE html><html lang="ja"><head><meta charset="utf-8">'
        + '<meta name="viewport" content="width=device-width"><title>Gmailを連携しています</title>'
        + `<meta http-equiv="refresh" content="0;url=${url}"></head>`
        + `<body><p><a href="${url}">画面が切り替わらない場合は、ここを押してください</a></p></body></html>`,
        {
            headers: {
                'Content-Type': 'text/html; charset=utf-8',
                'Cache-Control': 'no-store',
                'Content-Security-Policy': 'default-src \'none\'; frame-ancestors \'none\'',
                // 認可コードを含むURLを、外部サイトに伝えない
                'Referrer-Policy': 'same-origin',
            },
        },
    );
}
