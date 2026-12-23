// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import { redirect } from 'next/navigation';

import { getFeeData, getManageData } from './actions';
import AttendanceSummary from './_components/attendanceSummary';
import EventWorkspace from './_components/eventWorkspace';
import { Page, PageHeader } from '@/components/page';
import RefreshButton from '@/components/refreshButton';
import { Card, Fact, Facts } from '@/components/ui/card';
import { AdministratorRole } from '@/db/enums';
import { requireEventRole } from '@/utils/action';
import { ADMINISTRATOR_ROLES } from '@/utils/administratorRole';
import { formatDateTime } from '@/utils/dateTime';
import { getEventPhase } from '@/utils/eventPhase';

import type { ManageData } from './actions';

function formatPercent(value: number): string {
    if (!Number.isFinite(value)) return '0%';
    const normalized = Math.min(Math.max(value, 0), 1);
    return `${(normalized * 100).toFixed(1)}%`;
}

export default async function EventManagePage({ params }: { params: Promise<{ groupId: string; eventId: string }> }) {
    const { groupId, eventId } = await params;
    const { role } = await requireEventRole(groupId, eventId, ADMINISTRATOR_ROLES);
    // 受付担当は出欠状況を閲覧できないため、管理画面の最初のページとして当日受付を開く
    if (role === AdministratorRole.RECEPTIONIST) redirect(`/event/${groupId}/${eventId}/manage/receptions`);
    const [data, fee] = await Promise.all([getManageData(groupId, eventId), getFeeData(groupId, eventId)]);
    const currentPhase = getEventPhase({
        mailSent: data.invitation.mailSent,
        registrationEndsAt: data.event.registrationEndsAt,
        startsAt: data.event.startsAt,
        endsAt: data.event.endsAt,
    });

    return (
        <Page width="6xl" className="space-y-6">
            <PageHeader
                title="出欠状況"
                description={(
                    <p>
                        {formatDateTime(data.event.startsAt, '日時未定')}
                        {data.event.endsAt && ` 〜 ${formatDateTime(data.event.endsAt)}`}
                        {' ／ '}
                        {data.event.place || '会場未設定'}
                        {data.event.mapUrl && (
                            <a
                                className="ml-2 text-primary underline underline-offset-4"
                                href={data.event.mapUrl}
                                target="_blank"
                                rel="noreferrer"
                            >
                                地図を開く
                            </a>
                        )}
                    </p>
                )}
                actions={<RefreshButton size="sm">最新の状態に更新</RefreshButton>}
            />

            <Card as="section" aria-label="回答の集計" className="grid items-center gap-8 lg:grid-cols-[1fr_17rem] lg:gap-10">
                <AttendanceSummary attendance={data.attendance} />
                <InvitationFacts data={data} />
            </Card>

            <EventWorkspace
                groupId={groupId}
                eventId={eventId}
                data={data}
                fee={fee}
                currentPhase={currentPhase}
                canManage={role === AdministratorRole.ADMINISTRATOR}
            />
        </Page>
    );
}

/** 回答期限と、招待メールの送信・開封の状況 */
function InvitationFacts({ data: { event, invitation, mailOpen } }: { data: ManageData }) {
    const isClosed = event.registrationEndsAt !== null && new Date(event.registrationEndsAt) < new Date();
    const draftStatus = invitation.hasMail ? '下書き' : '未作成';
    const mailStatus = invitation.mailSent ? '送信済み' : draftStatus;
    return (
        <Facts className="content-start sm:max-lg:grid-cols-3 lg:border-l lg:pl-8">
            <Fact label="回答期限" value={formatDateTime(event.registrationEndsAt, '未設定')}>
                {isClosed && '締め切りました'}
                {!isClosed && invitation.mailSent && '回答を受け付けています'}
            </Fact>
            <Fact label="招待メール" value={mailStatus}>
                {invitation.mailSent && `最終送信 ${formatDateTime(invitation.sentAt)}`}
            </Fact>
            {invitation.mailSent && (
                <Fact label="招待メールの開封率" value={formatPercent(mailOpen.rate)}>
                    {mailOpen.total} 名中 {mailOpen.opened} 名が開封
                </Fact>
            )}
        </Facts>
    );
}
