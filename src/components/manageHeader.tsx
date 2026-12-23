// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef } from 'react';

import Breadcrumbs from '@/components/breadcrumbs';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

/** 管理画面のページ */
export type ManageTab = {
    /** 管理画面の最初のページからの相対パス */
    path: string;
    label: string;
    /** 未読の件数 */
    unread?: number;
};

/** 管理対象の名前と、管理画面のページを切り替えるタブ */
export default function ManageHeader({ label, title, basePath, tabs, breadcrumbs, link }: {
    /** 何の管理画面かを表す名前 */
    label: string;
    /** 管理対象の名前 */
    title: string;
    /** 管理画面の最初のページのパス */
    basePath: string;
    tabs: readonly ManageTab[];
    /** 管理画面より上の階層 */
    breadcrumbs: ReadonlyArray<{ label: string; href: string }>;
    /** 見出しの右側に表示するリンク */
    link: { label: string; href: string };
}) {
    const pathname = usePathname();
    const subPath = pathname.slice(basePath.length);

    // 狭い画面でも、現在のページのタブが見えるようにする
    const listReference = useRef<HTMLUListElement>(null);
    useEffect(() => {
        const list = listReference.current;
        const current = list?.querySelector<HTMLElement>('[aria-current="page"]');
        if (list && current) list.scrollLeft = current.offsetLeft - (list.clientWidth - current.offsetWidth) / 2;
    }, [pathname]);

    return (
        <div className="border-b bg-card">
            <div className="mx-auto max-w-6xl px-4 pt-4">
                <Breadcrumbs items={[...breadcrumbs, { label }]} />
                <div className="mt-2 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
                    <p className="text-xl font-bold wrap-anywhere">{title}</p>
                    <Link href={link.href} className="text-sm text-primary underline-offset-4 hover:underline">
                        {link.label}
                    </Link>
                </div>
                <nav aria-label={label}>
                    <ul ref={listReference} className="relative -mx-4 mt-3 flex overflow-x-auto px-2 sm:-mx-3 sm:px-0">
                        {tabs.map((tab) => {
                            const isCurrent = tab.path ? subPath.startsWith(tab.path) : !subPath;
                            return (
                                <li key={tab.path} className="shrink-0">
                                    <Link
                                        href={`${basePath}${tab.path}`}
                                        aria-current={isCurrent ? 'page' : undefined}
                                        className={cn(
                                            'block border-b-3 px-3 py-3 text-sm whitespace-nowrap',
                                            'outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset',
                                            isCurrent
                                                ? 'border-primary font-bold text-primary forced-colors:border-[Highlight]'
                                                : 'border-transparent forced-colors:border-[Canvas] text-muted-foreground hover:text-foreground',
                                        )}
                                    >
                                        {tab.label}
                                        {tab.unread ? (
                                            <Badge tone="alert" className="ml-1.5 px-1.5">
                                                <span className="sr-only">未読</span>
                                                {tab.unread}
                                            </Badge>
                                        ) : null}
                                    </Link>
                                </li>
                            );
                        })}
                    </ul>
                </nav>
            </div>
        </div>
    );
}
