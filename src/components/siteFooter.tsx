// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import Link from 'next/link';

import { OPERATOR } from '@/utils/operatorInfo';
import { SOURCE_CODE_URL } from '@/utils/projectInfo';

const LINK_CLASS = 'rounded-md px-3 py-2 hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring';

/** 全ページ共通のフッター（AGPLの定めにより、利用者がソースコードを入手できるようにリンクを置く） */
export default function SiteFooter() {
    return (
        <footer className="border-t bg-card">
            <nav
                aria-label="サイト情報"
                className="mx-auto flex max-w-6xl flex-wrap justify-center px-4 py-3 text-sm text-muted-foreground"
            >
                {OPERATOR && <Link href="/operator" className={LINK_CLASS}>運営者情報</Link>}
                <Link href="/credits" className={LINK_CLASS}>クレジット</Link>
                <a href={SOURCE_CODE_URL} target="_blank" rel="noreferrer" className={LINK_CLASS}>ソースコード</a>
            </nav>
        </footer>
    );
}
