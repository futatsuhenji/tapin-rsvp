// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import path from 'node:path';
import { readFile } from 'node:fs/promises';

import { eq } from 'drizzle-orm';

import { attendances } from '@/db/schema';
import { getDatabase } from '@/lib/database';
import { logger } from '@/lib/logger';

import type { NextRequest } from 'next/server';


const LOGO_HEADERS = {
    'Content-Type': 'image/png',
    'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0',
    'Pragma': 'no-cache',
    'Expires': '0',
};

let cachedLogo: Uint8Array<ArrayBuffer> | null = null;

async function getLogoImage(): Promise<Uint8Array<ArrayBuffer>> {
    if (!cachedLogo) {
        const logoPath = path.join(process.cwd(), 'public', 'logo.png');
        const buffer = await readFile(logoPath);
        cachedLogo = new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength);
    }
    return cachedLogo;
}


// メール開封の計測用画像として読み込まれるため、Server ActionではなくRoute Handlerとして提供する。
export async function GET(request: NextRequest) {
    const token = request.nextUrl.searchParams.get('token');

    if (token) {
        try {
            const database = await getDatabase();
            await database.update(attendances).set({ isMailOpened: true }).where(eq(attendances.secret, token));
        } catch (e) {
            logger.error({ err: e }, 'Failed to record mail open');
        }
    } else {
        logger.warn('Missing parameters for mail open tracking');
    }

    const logo = await getLogoImage();
    return new Response(logo, {
        status: 200,
        headers: {
            ...LOGO_HEADERS,
            'Content-Length': `${logo.byteLength}`,
        },
    });
}
