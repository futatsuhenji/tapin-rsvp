// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { usePathname } from 'next/navigation';

import Breadcrumbs from '@/components/breadcrumbs';

import type { BreadcrumbItem } from '@/components/breadcrumbs';

/** 管理ダッシュボード配下のページ名（ダッシュボードからの相対パスごと） */
const PAGE_LABELS: Record<string, string> = {
    '/administrators': '管理者の追加・管理',
    '/event': 'イベント情報編集',
    '/invitation': '招待メール設定',
    '/mailsend': '追加メール送信',
    '/reminder': 'リマインド送信',
    '/receptions': '当日出欠管理',
    '/receptions/checkin': 'QRコードで受付',
};


export default function ManageBreadcrumbs({ groupId, eventId, groupName, eventName }: {
    groupId: string;
    eventId: string;
    groupName: string;
    eventName: string;
}) {
    const pathname = usePathname();
    const eventPath = `/event/${groupId}/${eventId}`;
    const dashboardPath = `${eventPath}/manage`;
    const subPath = pathname.slice(dashboardPath.length);

    const items: BreadcrumbItem[] = [
        { label: 'マイページ', href: '/mypage' },
        { label: groupName, href: `/event/${groupId}` },
        { label: eventName, href: eventPath },
        { label: '管理ダッシュボード', href: subPath ? dashboardPath : undefined },
    ];
    if (subPath === '/receptions/checkin') {
        items.push({ label: PAGE_LABELS['/receptions'], href: `${dashboardPath}/receptions` });
    }
    if (subPath) items.push({ label: PAGE_LABELS[subPath] ?? '' });

    return <Breadcrumbs items={items} />;
}
