// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import { eq } from 'drizzle-orm';
import { notFound } from 'next/navigation';

import ScheduleForm from './_components/scheduleForm';
import { Page } from '@/components/page';
import RespondentRequired from '@/components/respondentRequired';
import { ButtonLink } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Alert } from '@/components/ui/message';
import { eventGroups, events } from '@/db/schema';
import { getDatabase } from '@/lib/database';
import { buildSchedulePath } from '@/utils/attendance';
import { formatDateTime } from '@/utils/dateTime';
import { findSchedule, getScheduleStatus, parseScheduleResponse } from '@/utils/schedule';
import { formatPeriod } from '@/utils/scheduleLabels';
import { findSurveyResponse, getSurveyRespondent } from '@/utils/survey';

export default async function ScheduleResponsePage({ params }: {
    params: Promise<{ groupId: string; eventId: string }>;
}) {
    const { groupId, eventId } = await params;
    const database = await getDatabase();
    const [event] = await database
        .select({
            name: events.name,
            startsAt: events.startsAt,
            endsAt: events.endsAt,
            groupId: events.groupId,
            groupName: eventGroups.name,
        })
        .from(events)
        .innerJoin(eventGroups, eq(eventGroups.id, events.groupId))
        .where(eq(events.id, eventId));
    if (!event || event.groupId !== groupId) notFound();

    // 候補日は、イベントの参加者にのみ表示する
    const { respondent, authenticated } = await getSurveyRespondent(groupId, eventId);
    const found = respondent && await findSchedule(database, eventId);
    const status = found ? getScheduleStatus(found) : 'draft';
    const response = found && await findSurveyResponse(found.survey.id, respondent.userId);
    const closesAt = found?.survey.closesAt;

    return (
        <Page width="2xl" className="space-y-6">
            <header>
                <p className="text-sm text-muted-foreground">{event.groupName}</p>
                <p className="mt-1 font-bold wrap-anywhere">{event.name}</p>
                <h1 className="mt-4 text-3xl leading-tight font-bold">日程調整</h1>
                {status === 'open' && closesAt && (
                    <p className="mt-2 text-sm text-muted-foreground">締切 {formatDateTime(closesAt.toISOString())}</p>
                )}
            </header>
            {!respondent && (
                <RespondentRequired authenticated={authenticated} path={buildSchedulePath({ groupId, eventId })} />
            )}
            {respondent && (!found || status === 'draft') && (
                <Card as="section">
                    <p>現在、日程調整は行っていません。</p>
                </Card>
            )}
            {status === 'decided' && (
                <Alert tone="success">
                    <p>日程が決まりました</p>
                    <p className="mt-1 text-lg font-bold">
                        {formatPeriod({
                            startsAt: event.startsAt?.toISOString() ?? null,
                            endsAt: event.endsAt?.toISOString() ?? null,
                        })}
                    </p>
                </Alert>
            )}
            {found && status !== 'draft' && (
                <>
                    {found.schedule.description && (
                        <p className="leading-relaxed whitespace-pre-wrap wrap-anywhere">
                            {found.schedule.description}
                        </p>
                    )}
                    <ScheduleForm
                        key={found.survey.id}
                        groupId={groupId}
                        eventId={eventId}
                        surveyId={found.survey.id}
                        candidates={found.schedule.candidates}
                        respondent={{ name: respondent.name, email: respondent.email }}
                        savedResponse={response && parseScheduleResponse(response.data)}
                        respondedAt={response?.updatedAt.toISOString() ?? null}
                        status={status}
                    />
                </>
            )}
            {respondent && <ButtonLink href={`/event/${groupId}/${eventId}`}>イベントページへ</ButtonLink>}
        </Page>
    );
}
