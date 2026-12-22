// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef } from 'react';

import Breadcrumbs from '@/components/breadcrumbs';
import { cn } from '@/lib/utils';

/** 管理画面の各ページ（管理ダッシュボードからの相対パスごと） */
const TABS: ReadonlyArray<{ path: string; label: string }> = [
    { path: '', label: '出欠状況' },
    { path: '/event', label: 'イベント情報' },
    { path: '/invitation', label: '招待メール' },
    { path: '/reminder', label: 'リマインド' },
    { path: '/mailsend', label: 'お知らせメール' },
    { path: '/receptions', label: '当日受付' },
    { path: '/administrators', label: '管理者' },
];

/** イベント名と、管理画面のページを切り替えるタブ */
export default function ManageHeader({ groupId, eventId, groupName, eventName }: {
    groupId: string;
    eventId: string;
    groupName: string;
    eventName: string;
}) {
    const pathname = usePathname();
    const eventPath = `/event/${groupId}/${eventId}`;
    const dashboardPath = `${eventPath}/manage`;
    const subPath = pathname.slice(dashboardPath.length);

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
                <Breadcrumbs
                    items={[
                        { label: 'マイページ', href: '/mypage' },
                        { label: groupName, href: `/event/${groupId}` },
                        { label: 'イベントの管理' },
                    ]}
                />
                <div className="mt-2 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
                    <p className="text-xl font-bold wrap-anywhere">{eventName}</p>
                    <Link href={eventPath} className="text-sm text-primary underline-offset-4 hover:underline">
                        参加者向けページを見る
                    </Link>
                </div>
                <nav aria-label="イベントの管理">
                    <ul ref={listReference} className="relative -mx-4 mt-3 flex overflow-x-auto px-2 sm:-mx-3 sm:px-0">
                        {TABS.map((tab) => {
                            const isCurrent = tab.path ? subPath.startsWith(tab.path) : !subPath;
                            return (
                                <li key={tab.path} className="shrink-0">
                                    <Link
                                        href={`${dashboardPath}${tab.path}`}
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
