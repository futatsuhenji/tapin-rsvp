// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams } from 'next/navigation';

import { getManageData } from './actions';
import type { ManageData } from './actions';
import AttendanceSummary from './_components/attendanceSummary';
import { EventPhaseNavigator, PhaseGuide } from './_components/eventPhaseView';
import FeeSection from './_components/feeSection';
import { AddParticipantForm, ImportParticipantsForm } from './_components/participantForms';
import ParticipantTable from './_components/participantTable';
import { Page, PageHeader, PageMessage } from '@/components/page';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardHeader, EmptyState, Fact, Facts } from '@/components/ui/card';
import { Alert } from '@/components/ui/message';
import { formatDateTime } from '@/utils/dateTime';
import { getEventPhase } from '@/utils/eventPhase';

import type { EventPhase } from '@/utils/eventPhase';
import type { FetchState } from '@/utils/uiState';

function formatPercent(value: number): string {
    if (!Number.isFinite(value)) return '0%';
    const normalized = Math.min(Math.max(value, 0), 1);
    return `${(normalized * 100).toFixed(1)}%`;
}

export default function EventManagePage() {
    const { groupId, eventId } = useParams<{ groupId: string; eventId: string }>();

    const [fetchState, setFetchState] = useState<FetchState>('loading');
    const [data, setData] = useState<ManageData | null>(null);
    // 表示するフェーズ（未選択の場合はイベントの状態から判定した現在のフェーズ）
    const [selectedPhase, setSelectedPhase] = useState<EventPhase | null>(null);

    const reload = useCallback(async () => {
        setFetchState('loading');
        try {
            setData(await getManageData(groupId, eventId));
            setFetchState('idle');
        } catch (e) {
            console.error(e);
            setFetchState('error');
        }
    }, [groupId, eventId]);

    useEffect(() => {
        void reload();
    }, [reload]);

    const currentPhase = useMemo<EventPhase>(() => (data
        ? getEventPhase({
            mailSent: data.invitation.mailSent,
            registrationEndsAt: data.event.registrationEndsAt,
            startsAt: data.event.startsAt,
            endsAt: data.event.endsAt,
        })
        : 'beforeInvitation'), [data]);
    const phase = selectedPhase ?? currentPhase;

    if (!data) {
        return fetchState === 'error'
            ? <PageMessage onRetry={() => void reload()}>出欠状況を取得できませんでした。</PageMessage>
            : <PageMessage>出欠状況を読み込んでいます…</PageMessage>;
    }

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
                actions={(
                    <Button variant="ghost" size="sm" onClick={() => void reload()} disabled={fetchState === 'loading'}>
                        {fetchState === 'loading' ? '更新中…' : '最新の状態に更新'}
                    </Button>
                )}
            />
            {fetchState === 'error' && (
                <Alert tone="error">最新の状態を取得できませんでした。前回取得した内容を表示しています。</Alert>
            )}

            <Card as="section" aria-label="回答の集計" className="grid items-center gap-8 lg:grid-cols-[1fr_17rem] lg:gap-10">
                <AttendanceSummary attendance={data.attendance} />
                <InvitationFacts data={data} />
            </Card>

            <section aria-label="イベントの進め方">
                <EventPhaseNavigator current={currentPhase} selected={phase} onSelect={setSelectedPhase} />
                <PhaseGuide phase={phase} groupId={groupId} eventId={eventId} />
            </section>

            <ParticipantSection
                groupId={groupId}
                eventId={eventId}
                data={data}
                canAdd={phase !== 'ongoing' && phase !== 'finished'}
                onChange={reload}
            />

            {phase !== 'beforeInvitation' && <FeeSection groupId={groupId} eventId={eventId} revision={data} />}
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

type AddMethod = 'single' | 'csv';

/** 参加者の一覧と追加 */
function ParticipantSection({ groupId, eventId, data, canAdd, onChange }: {
    groupId: string;
    eventId: string;
    data: ManageData;
    canAdd: boolean;
    onChange: () => Promise<void>;
}) {
    const [addMethod, setAddMethod] = useState<AddMethod | null>(null);
    const formProperties = { groupId, eventId, mailSent: data.invitation.mailSent, onAdded: onChange };
    const toggle = (method: AddMethod) => setAddMethod((previous) => (previous === method ? null : method));

    return (
        <Card as="section" id="participants" className="scroll-mt-4">
            <CardHeader title={`参加者（${data.attendees.length} 名）`}>
                <div className="flex flex-wrap gap-2">
                    <a
                        href={`/api/events/${groupId}/${eventId}/manage/members/export`}
                        download
                        className={buttonVariants({ variant: 'ghost', size: 'sm' })}
                    >
                        CSVで書き出す
                    </a>
                    {canAdd && (
                        <>
                            <Button
                                variant="secondary"
                                size="sm"
                                aria-expanded={addMethod === 'csv'}
                                onClick={() => toggle('csv')}
                            >
                                CSVから追加
                            </Button>
                            <Button size="sm" aria-expanded={addMethod === 'single'} onClick={() => toggle('single')}>
                                参加者を追加
                            </Button>
                        </>
                    )}
                </div>
            </CardHeader>

            {canAdd && addMethod && (
                <div className="mt-4 rounded-md bg-muted p-4 sm:p-5">
                    {addMethod === 'single'
                        ? <AddParticipantForm {...formProperties} />
                        : <ImportParticipantsForm {...formProperties} />}
                </div>
            )}

            {data.delivery.undeliverable > 0 && (
                <Alert tone="error" className="mt-4">
                    メールが届かなかった参加者が {data.delivery.undeliverable} 名います（「不達」の表示）。
                    メールアドレスに誤りがないか確認し、必要に応じて正しいアドレスで参加者を追加し直してください。
                </Alert>
            )}

            <div className="mt-4">
                {data.attendees.length === 0 ? (
                    <EmptyState title="参加者がまだいません">
                        {canAdd && '「参加者を追加」またはCSVファイルから、招待する人を登録してください。'}
                    </EmptyState>
                ) : (
                    <ParticipantTable
                        groupId={groupId}
                        eventId={eventId}
                        attendees={data.attendees}
                        onRemoved={onChange}
                    />
                )}
            </div>
        </Card>
    );
}
