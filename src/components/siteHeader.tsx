// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import Image from 'next/image';
import Link from 'next/link';

import logo from '../../public/logo.png';
import { cn } from '@/lib/utils';
import { getJwtFromCookieStore } from '@/utils/auth';

const LINK_CLASS = 'rounded-md px-3 py-2 hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring';

/** 全ページ共通のヘッダー（マイページなどへのリンクは、ログイン中のみ表示する） */
export default async function SiteHeader() {
    const isLoggedIn = Boolean(await getJwtFromCookieStore());
    return (
        <header className="border-b bg-card">
            <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4">
                <Link
                    href={isLoggedIn ? '/mypage' : '/'}
                    className="-ml-1 rounded-md focus-visible:outline-2 focus-visible:outline-ring"
                >
                    {/* ロゴは白地に黒の画像のため、背景になじむように合成する（ダークモードでは反転する） */}
                    <Image
                        src={logo}
                        alt="Tap'n出欠"
                        height={36}
                        priority
                        className={cn(
                            'h-9 w-auto mix-blend-multiply dark:mix-blend-screen dark:invert',
                            'forced-colors:mix-blend-normal forced-colors:filter-none',
                        )}
                    />
                </Link>
                {isLoggedIn && (
                    <nav aria-label="アカウント" className="-mr-3 flex text-sm">
                        <Link href="/mypage" className={LINK_CLASS}>マイページ</Link>
                        <Link href="/settings" className={LINK_CLASS}>設定</Link>
                    </nav>
                )}
            </div>
        </header>
    );
}
