// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useEffect, useMemo, useState } from 'react';
import { useParams, useSearchParams } from 'next/navigation';

import { getResponseEventInfo } from './actions';
import { Page } from '@/components/page';
import { ButtonLink, buttonVariants } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Alert } from '@/components/ui/message';

const messages: Record<string, { title: string; detail: string; tone: 'success' | 'warn' }> = {
    attend: { title: '出席で受け付けました', detail: '当日お待ちしています。', tone: 'success' },
    absence: { title: '欠席で受け付けました', detail: 'ご回答ありがとうございます。', tone: 'success' },
    closed: { title: '回答期限を過ぎています', detail: '回答期限を過ぎているため、出欠の回答を受け付けられませんでした。', tone: 'warn' },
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
        <Page width="xl">
            <Card>
                <Alert tone={message.tone} className="p-5">
                    <h1 className="text-2xl font-bold">{message.title}</h1>
                    <p className="mt-1">{message.detail}</p>
                </Alert>

                <div className="mt-6" aria-busy={loading}>
                    <p className="text-sm text-muted-foreground">
                        {loading ? 'イベントの情報を読み込んでいます…' : eventInfo.groupName}
                    </p>
                    {eventInfo.eventName && (
                        <p className="mt-1 text-xl font-bold wrap-anywhere">{eventInfo.eventName}</p>
                    )}
                </div>

                <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
                    {decision !== 'closed' && groupId && eventId && (
                        <ButtonLink href={`/event/${groupId}/${eventId}`} prefetch={false}>
                            回答の確認・コメントの入力
                        </ButtonLink>
                    )}
                    {calendarUrl && (
                        <a
                            className={buttonVariants({ variant: 'secondary' })}
                            href={calendarUrl}
                            target="_blank"
                            rel="noreferrer"
                        >
                            Google カレンダーに追加
                        </a>
                    )}
                </div>
            </Card>
        </Page>
    );
}
