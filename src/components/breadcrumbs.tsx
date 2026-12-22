// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import Link from 'next/link';

export type BreadcrumbItem = {
    label: string;
    /** 省略した場合は現在のページとして表示する */
    href?: string;
};


export default function Breadcrumbs({ items }: { items: ReadonlyArray<BreadcrumbItem> }) {
    return (
        <nav aria-label="パンくずリスト">
            <ol className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
                {items.map((item, index) => (
                    <li key={item.href ?? item.label} className="flex min-w-0 items-center gap-2">
                        {index > 0 && <span aria-hidden="true">/</span>}
                        {item.href ? (
                            <Link href={item.href} className="max-w-[16rem] truncate text-primary underline-offset-4 hover:underline">{item.label}</Link>
                        ) : (
                            <span aria-current="page" className="max-w-[16rem] truncate">{item.label}</span>
                        )}
                    </li>
                ))}
            </ol>
        </nav>
    );
}
