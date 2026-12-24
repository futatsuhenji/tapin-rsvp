// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import CandidateSummary from './_components/candidateSummary';
import ResponseTable from './_components/responseTable';
import ScheduleMailForm from './_components/scheduleMailForm';
import ScheduleOperations from './_components/scheduleOperations';
import { getDecisionTarget, getManagedSchedule } from './data';
import { Page, PageHeader } from '@/components/page';
import RefreshButton from '@/components/refreshButton';
import { Badge } from '@/components/ui/badge';
import { ButtonLink } from '@/components/ui/button';
import { Card, CardHeader, EmptyState } from '@/components/ui/card';
import { Alert } from '@/components/ui/message';
import { getDatabase } from '@/lib/database';
import { formatDateTime } from '@/utils/dateTime';
import { getDecisionWarnings, hasAnsweredAll, isSamePeriod } from '@/utils/schedule';
import { SCHEDULE_STATUS_LABELS, formatPeriod } from '@/utils/scheduleLabels';

const STATUS_TONES = { draft: 'amber', open: 'green', closed: 'gray', decided: 'blue' } as const;

export default async function ScheduleManagePage({ params }: {
    params: Promise<{ groupId: string; eventId: string }>;
}) {
    const { groupId, eventId } = await params;
    const managed = await getManagedSchedule(groupId, eventId);
    const editPath = `/event/${groupId}/${eventId}/manage/schedule/edit`;

    if (!managed) {
        return (
            <Page width="3xl" className="space-y-6">
                <PageHeader
                    title="日程調整"
                    description="招待メールを送る前に、参加者へ候補日の都合を聞いて、イベントの日時を決められます。"
                    actions={<ButtonLink href={editPath} variant="primary">日程調整を作成</ButtonLink>}
                />
                <EmptyState title="日程調整はまだありません">
                    作成した日程調整は、公開するまで参加者には見えません。
                </EmptyState>
            </Page>
        );
    }

    const { id: surveyId, status, schedule, participants } = managed;
    const event = await getDecisionTarget(await getDatabase(), eventId);
    const decided = schedule.candidates.find(({ id }) => id === schedule.decision?.candidateId);
    const isEventChanged = decided !== undefined && !isSamePeriod(decided, event);
    const isDeadlineLate = event.registrationEndsAt !== null
        && event.startsAt !== null
        && event.registrationEndsAt > event.startsAt;
    const respondedCount = participants.filter(({ response }) => response !== null).length;
    const answeredAllCount = participants.filter(({ response }) => hasAnsweredAll(schedule, response)).length;
    const ids = { groupId, eventId, surveyId };

    return (
        <Page width="4xl" className="space-y-6">
            <PageHeader
                title="日程調整"
                description={(
                    <p className="flex flex-wrap items-center gap-x-4 gap-y-1">
                        <Badge tone={STATUS_TONES[status]}>{SCHEDULE_STATUS_LABELS[status]}</Badge>
                        <span>締切 {formatDateTime(managed.closesAt, 'なし')}</span>
                    </p>
                )}
                actions={status !== 'decided' && <ButtonLink href={editPath} size="sm">編集</ButtonLink>}
            />
            {decided && (
                <Alert tone={isEventChanged || isDeadlineLate ? 'warn' : 'success'}>
                    <p className="text-base font-bold">確定した日程: {formatPeriod(decided)}</p>
                    <p className="mt-1">
                        {isEventChanged
                            ? `確定した後に、イベントの日時が「${formatPeriod(event)}」に変更されています。参加者には、変更後の日時を表示します。`
                            : 'イベントの日時に反映しました。招待メールは自動では送信されません。'}
                    </p>
                    {isDeadlineLate && (
                        <p className="mt-1">
                            出欠の回答期限（{formatDateTime(event.registrationEndsAt)}）が、開始日時より後になっています。「イベント情報」で見直してください。
                        </p>
                    )}
                </Alert>
            )}
            <ScheduleOperations
                {...ids}
                status={status}
                responseCount={respondedCount}
                restoredPeriod={schedule.decision && !isEventChanged ? formatPeriod(schedule.decision.previous) : null}
            />
            {(status === 'open' || status === 'decided') && (
                <ScheduleMailForm
                    key={status}
                    {...ids}
                    kind={status === 'open' ? 'invitation' : 'decision'}
                    total={participants.length}
                    unanswered={participants.length - answeredAllCount}
                />
            )}
            <Card as="section">
                <CardHeader
                    title="候補日"
                    description={<span className="whitespace-pre-line">{schedule.description}</span>}
                >
                    <RefreshButton size="sm">最新の回答に更新</RefreshButton>
                </CardHeader>
                <CandidateSummary
                    {...ids}
                    candidates={schedule.candidates.map((candidate) => ({
                        ...candidate,
                        warnings: getDecisionWarnings(candidate, event),
                    }))}
                    participants={participants}
                    decidedId={decided?.id ?? null}
                    canDecide={status !== 'draft'}
                    currentPeriod={formatPeriod(event)}
                />
            </Card>
            <Card as="section">
                <CardHeader
                    title="回答表"
                    description={`参加者 ${participants.length} 名のうち ${respondedCount} 名が回答しました。`}
                />
                <ResponseTable
                    candidates={schedule.candidates}
                    participants={participants}
                    decidedId={decided?.id ?? null}
                />
            </Card>
        </Page>
    );
}
