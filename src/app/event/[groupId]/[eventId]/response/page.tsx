// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-FileCopyrightText: 2026 Yu Yokoyama <25w6105e@shinshu-u.ac.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import { eq } from 'drizzle-orm';

import { Page } from '@/components/page';
import { ButtonLink, buttonVariants } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Alert } from '@/components/ui/message';
import { eventGroups, events } from '@/db/schema';
import { getDatabase } from '@/lib/database';

const MESSAGES: Record<string, { title: string; detail: string; tone: 'success' | 'warn' }> = {
    attend: { title: '出席で受け付けました', detail: '当日お待ちしています。', tone: 'success' },
    absence: { title: '欠席で受け付けました', detail: 'ご回答ありがとうございます。', tone: 'success' },
    closed: { title: '回答期限を過ぎています', detail: '回答期限を過ぎているため、出欠の回答を受け付けられませんでした。', tone: 'warn' },
};

type EventInfo = {
    groupName: string;
    eventName: string;
    startsAt: Date | null;
    endsAt: Date | null;
    place: string | null;
};

/**
 * 出欠回答完了ページに表示するイベント情報を取得する。
 *
 * @param groupId - グループID
 * @param eventId - イベントID
 * @returns イベント情報、またはnull（イベントが存在しない場合）
 */
async function getResponseEventInfo(groupId: string, eventId: string): Promise<EventInfo | null> {
    const database = await getDatabase();
    const [event] = await database
        .select({
            name: events.name,
            startsAt: events.startsAt,
            endsAt: events.endsAt,
            place: events.place,
            group: { name: eventGroups.name, id: eventGroups.id },
        })
        .from(events)
        .innerJoin(eventGroups, eq(eventGroups.id, events.groupId))
        .where(eq(events.id, eventId));

    if (!event || event.group.id !== groupId) return null;

    return {
        groupName: event.group.name,
        eventName: event.name,
        startsAt: event.startsAt,
        endsAt: event.endsAt,
        place: event.place,
    };
}

function formatGoogleDate(value: Date): string {
    return value.toISOString().replaceAll(/[-:]|\.\d{3}/g, '');
}

/**
 * Google カレンダーにイベントを追加するURLを生成する。
 *
 * @param event - イベント情報
 * @param eventPageUrl - イベントページのURL
 * @returns URL（開始日時が未定の場合は null）
 */
function buildCalendarUrl(event: EventInfo, eventPageUrl: string): string | null {
    if (!event.startsAt) return null;
    const parameters = new URLSearchParams({
        action: 'TEMPLATE',
        text: event.eventName,
        dates: `${formatGoogleDate(event.startsAt)}/${formatGoogleDate(event.endsAt ?? event.startsAt)}`,
        details: `グループ: ${event.groupName}\nイベント: ${event.eventName}\n詳細: ${eventPageUrl}`,
        sf: 'true',
        output: 'xml',
    });
    if (event.place) parameters.set('location', event.place);
    return `https://www.google.com/calendar/render?${parameters}`;
}

export default async function AttendanceResponsePage({ params, searchParams }: {
    params: Promise<{ groupId: string; eventId: string }>;
    searchParams: Promise<{ decision?: string }>;
}) {
    const { groupId, eventId } = await params;
    const { decision = 'attend' } = await searchParams;
    const message = MESSAGES[decision] ?? MESSAGES.attend;

    const event = await getResponseEventInfo(groupId, eventId);
    const calendarUrl = event && decision === 'attend'
        ? buildCalendarUrl(event, `${process.env.NEXT_PUBLIC_APP_URL}/event/${groupId}/${eventId}`)
        : null;

    return (
        <Page width="xl">
            <Card>
                <Alert tone={message.tone} className="p-5">
                    <h1 className="text-2xl font-bold">{message.title}</h1>
                    <p className="mt-1">{message.detail}</p>
                </Alert>

                {event && (
                    <div className="mt-6">
                        <p className="text-sm text-muted-foreground">{event.groupName}</p>
                        <p className="mt-1 text-xl font-bold wrap-anywhere">{event.eventName}</p>
                    </div>
                )}

                <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
                    {decision !== 'closed' && (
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
