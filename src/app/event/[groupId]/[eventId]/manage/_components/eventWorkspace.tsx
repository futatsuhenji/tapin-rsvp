// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useState } from 'react';

import { EventPhaseNavigator, PhaseGuide } from './eventPhaseView';
import FeeSection from './feeSection';
import { AddParticipantForm, ImportParticipantsForm } from './participantForms';
import ParticipantTable from './participantTable';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardHeader, EmptyState } from '@/components/ui/card';
import { Alert } from '@/components/ui/message';

import type { FeeData, ManageData } from '../actions';
import type { EventPhase } from '@/utils/eventPhase';

/** フェーズごとの案内と、フェーズに応じた参加者・会費の管理 */
export default function EventWorkspace({ groupId, eventId, data, fee, currentPhase, canManage }: {
    groupId: string;
    eventId: string;
    data: ManageData;
    fee: FeeData;
    currentPhase: EventPhase;
    /** 参加者や会費を変更できるか（できない場合は閲覧のみ） */
    canManage: boolean;
}) {
    // 表示するフェーズ（未選択の場合はイベントの状態から判定した現在のフェーズ）
    const [selectedPhase, setSelectedPhase] = useState<EventPhase | null>(null);
    const phase = selectedPhase ?? currentPhase;

    return (
        <>
            {canManage && (
                <section aria-label="イベントの進め方">
                    <EventPhaseNavigator current={currentPhase} selected={phase} onSelect={setSelectedPhase} />
                    <PhaseGuide phase={phase} groupId={groupId} eventId={eventId} />
                </section>
            )}

            <ParticipantSection
                groupId={groupId}
                eventId={eventId}
                data={data}
                canManage={canManage}
                canAdd={canManage && phase !== 'ongoing' && phase !== 'finished'}
            />

            {phase !== 'beforeInvitation' && (
                <FeeSection groupId={groupId} eventId={eventId} data={fee} canEdit={canManage} />
            )}
        </>
    );
}

type AddMethod = 'single' | 'csv';

/** 参加者の一覧と追加 */
function ParticipantSection({ groupId, eventId, data, canManage, canAdd }: {
    groupId: string;
    eventId: string;
    data: ManageData;
    canManage: boolean;
    canAdd: boolean;
}) {
    const [addMethod, setAddMethod] = useState<AddMethod | null>(null);
    const formProperties = { groupId, eventId, mailSent: data.invitation.mailSent, detailLabels: data.detailLabels };
    const toggle = (method: AddMethod) => setAddMethod((previous) => (previous === method ? null : method));

    return (
        <Card as="section" id="participants" className="scroll-mt-4">
            <CardHeader title={`参加者（${data.attendees.length} 名）`}>
                <div className="flex flex-wrap gap-2">
                    {canManage && (
                        <a
                            href={`/api/events/${groupId}/${eventId}/manage/members/export`}
                            download
                            className={buttonVariants({ variant: 'ghost', size: 'sm' })}
                        >
                            CSVで書き出す
                        </a>
                    )}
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
                    {canManage && 'メールアドレスに誤りがないか確認し、必要に応じて正しいアドレスで参加者を追加し直してください。'}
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
                        detailLabels={data.detailLabels}
                        mailSent={data.invitation.mailSent}
                        canEdit={canManage}
                    />
                )}
            </div>
        </Card>
    );
}
