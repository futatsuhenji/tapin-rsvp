// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useState } from 'react';

import { removeMember } from '../actions';
import type { ManageData } from '../actions';
import AttendanceHistoryButton from './attendanceHistoryButton';
import EditParticipantButton from './editParticipantButton';
import { useDialogs } from '@/components/dialogProvider';
import ParticipantDetailList from '@/components/participantDetailList';
import { AttendanceBadge, Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Message } from '@/components/ui/message';
import { Table, TableCell, TableRow } from '@/components/ui/table';
import { formatDateTime } from '@/utils/dateTime';

type Attendee = ManageData['attendees'][number];

/** 参加者と回答の一覧 */
export default function ParticipantTable({ groupId, eventId, attendees, detailLabels, mailSent, canEdit }: {
    groupId: string;
    eventId: string;
    attendees: ReadonlyArray<Attendee>;
    /** イベントの参加者の追加情報に使われている項目名 */
    detailLabels: readonly string[];
    /** 招待メールを送信済みか */
    mailSent: boolean;
    /** 参加者の情報の変更と、参加者の削除ができるか */
    canEdit: boolean;
}) {
    const { confirm } = useDialogs();
    const [removingId, setRemovingId] = useState<string | null>(null);
    const [error, setError] = useState('');

    const handleRemove = async (attendee: Attendee) => {
        const confirmed = await confirm({
            title: `${attendee.name} さんを参加者から削除しますか？`,
            confirmLabel: '削除',
            isDanger: true,
        });
        if (!confirmed) return;
        setRemovingId(attendee.id);
        setError('');
        try {
            const result = await removeMember(groupId, eventId, attendee.id);
            if (!result.ok) setError(result.message);
        } catch (e) {
            console.error(e);
            setError('参加者の削除に失敗しました');
        } finally {
            setRemovingId(null);
        }
    };

    return (
        <>
            {error && <Message tone="error" className="mb-3">{error}</Message>}
            <Table headers={['参加者', '回答', 'コメント', '更新', '操作']}>
                {attendees.map((attendee) => (
                    <TableRow key={attendee.id}>
                        <TableCell>
                            <p className="font-bold wrap-anywhere">{attendee.name}</p>
                            {attendee.email && (
                                <p className="text-muted-foreground wrap-anywhere">{attendee.email}</p>
                            )}
                            <ParticipantDetailList details={attendee.details} />
                        </TableCell>
                        <TableCell label="回答">
                            <div className="flex flex-wrap gap-1.5">
                                <AttendanceBadge status={attendee.status} opened={attendee.isMailOpened} />
                                {attendee.deliveryFailedAt && (
                                    <Badge tone="alert" title={attendee.deliveryError ?? undefined}>不達</Badge>
                                )}
                            </div>
                        </TableCell>
                        <TableCell label="コメント" className={attendee.comment ? undefined : 'hidden'}>
                            <p className="max-w-xs whitespace-pre-wrap wrap-anywhere">{attendee.comment}</p>
                        </TableCell>
                        <TableCell label="更新" className="text-muted-foreground md:whitespace-nowrap">
                            {formatDateTime(attendee.updatedAt)}
                        </TableCell>
                        <TableCell className="md:w-px">
                            <div className="-ml-2.5 flex gap-1 md:-my-1.5 md:ml-0">
                                <AttendanceHistoryButton
                                    groupId={groupId}
                                    eventId={eventId}
                                    userId={attendee.id}
                                    userName={attendee.name}
                                />
                                {canEdit && (
                                    <>
                                        <EditParticipantButton
                                            groupId={groupId}
                                            eventId={eventId}
                                            attendee={attendee}
                                            detailLabels={detailLabels}
                                            mailSent={mailSent}
                                            onInvitationError={setError}
                                        />
                                        <Button
                                            variant="danger"
                                            size="xs"
                                            aria-label={`${attendee.name} さんを削除`}
                                            disabled={removingId !== null}
                                            onClick={() => void handleRemove(attendee)}
                                        >
                                            {removingId === attendee.id ? '削除中…' : '削除'}
                                        </Button>
                                    </>
                                )}
                            </div>
                        </TableCell>
                    </TableRow>
                ))}
            </Table>
        </>
    );
}
