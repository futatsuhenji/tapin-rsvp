// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useEffect, useMemo, useState } from 'react';
import { useParams, useSearchParams } from 'next/navigation';

import { getResponseEventInfo } from './actions';
import { Page } from '@/components/page';
import { buttonVariants } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';

const messages: Record<string, { title: string; detail: string }> = {
    attend: { title: '参加を受け付けました', detail: 'ご回答ありがとうございます。' },
    absence: { title: '不参加を受け付けました', detail: 'ご回答ありがとうございます。' },
    closed: { title: '回答期限を過ぎています', detail: '回答期限を過ぎているため、出欠の回答を受け付けられませんでした。' },
};

type EventInfo = {
    groupName: string;
    eventName: string;
    startsAt?: string | null;
    endsAt?: string | null;
    place?: string | null;
};

export default function AttendanceResponsePage() {
    const { groupId, eventId } = useParams<{ groupId: string; eventId: string }>();
    const searchParameters = useSearchParams();
    const decision = searchParameters.get('decision') ?? 'attend';
    const message = messages[decision] ?? messages.attend;

    const [eventInfo, setEventInfo] = useState<EventInfo>({ groupName: '', eventName: '' });
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        const fetchNames = async () => {
            if (!groupId || !eventId) return;
            try {
                const data = await getResponseEventInfo(groupId, eventId);
                if (data) setEventInfo(data);
            } finally {
                setLoading(false);
            }
        };
        fetchNames();
    }, [groupId, eventId]);

    const eventPageUrl = useMemo(() => {
        if (!groupId || !eventId) return null;
        if (globalThis.window === undefined) return null;
        return `${globalThis.location.origin}/event/${groupId}/${eventId}`;
    }, [eventId, groupId]);

    // eslint-disable-next-line unicorn/consistent-function-scoping
    const formatGoogleDate = (value: string) => new Date(value).toISOString().replaceAll(/[-:]|\.\d{3}/g, '');

    const calendarUrl = useMemo(() => {
        if (decision !== 'attend' || !eventInfo.startsAt) return null;
        const start = formatGoogleDate(eventInfo.startsAt);
        const endValue = eventInfo.endsAt ?? eventInfo.startsAt;
        const end = formatGoogleDate(endValue);
        const parameters = new URLSearchParams({
            action: 'TEMPLATE',
            text: eventInfo.eventName || 'イベント',
            dates: `${start}/${end}`,
        });
        const details = [
            eventInfo.groupName ? `グループ: ${eventInfo.groupName}` : '',
            eventInfo.eventName ? `イベント: ${eventInfo.eventName}` : '',
            eventPageUrl ? `詳細: ${eventPageUrl}` : '',
        ]
            .filter(Boolean)
            .join('\n');
        if (details) parameters.set('details', details);
        if (eventInfo.place) parameters.set('location', eventInfo.place);
        parameters.set('sf', 'true');
        parameters.set('output', 'xml');
        return `https://www.google.com/calendar/render?${parameters.toString()}`;
    }, [decision, eventInfo, eventPageUrl]);

    return (
        <Page width="2xl">
            <Card className="p-8">
                <h1 className="text-2xl font-semibold text-gray-900">{message.title}</h1>
                <p className="mt-2 text-gray-700">{message.detail}</p>

                <div className="mt-6 rounded-md bg-blue-50 px-4 py-3 text-blue-800">
                    <p className="text-sm font-semibold">{loading ? '読み込み中…' : eventInfo.groupName || 'グループ名 未取得'}</p>
                    <p className="text-lg font-bold">{loading ? '' : eventInfo.eventName || 'イベント名 未取得'}</p>
                </div>

                {calendarUrl && (
                    <a
                        className={cn(buttonVariants({ variant: 'success' }), 'mt-6')}
                        href={calendarUrl}
                        target="_blank"
                        rel="noreferrer"
                    >
                        Google カレンダーに追加
                    </a>
                )}

                {decision !== 'closed' && groupId && eventId && (
                    <a
                        className="mt-6 ml-0 inline-flex items-center text-sm text-blue-600 hover:underline sm:ml-4"
                        href={`/event/${groupId}/${eventId}`}
                    >
                        回答内容の確認・コメントの入力はこちら
                    </a>
                )}

                <p className="mt-6 text-sm text-gray-500">このページは出欠登録結果を表示しています。</p>
            </Card>
        </Page>
    );
}
