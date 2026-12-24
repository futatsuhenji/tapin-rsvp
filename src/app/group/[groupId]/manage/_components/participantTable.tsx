// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useState } from 'react';

import { removeParticipant } from '../actions';
import { useDialogs } from '@/components/dialogProvider';
import ParticipantDetailList from '@/components/participantDetailList';
import { Button } from '@/components/ui/button';
import { Message } from '@/components/ui/message';
import { Table, TableCell, TableRow } from '@/components/ui/table';

import type { GroupParticipant } from '@/utils/groupParticipants';

/** グループの参加者の一覧 */
export default function ParticipantTable({ groupId, participants }: {
    groupId: string;
    participants: readonly GroupParticipant[];
}) {
    const { confirm } = useDialogs();
    const [removingId, setRemovingId] = useState<string | null>(null);
    const [error, setError] = useState('');

    const handleRemove = async ({ id, name }: GroupParticipant) => {
        const confirmed = await confirm({
            title: `${name} さんを削除しますか？`,
            message: '今後作成するイベントには追加されなくなります。',
            confirmLabel: '削除',
            isDanger: true,
        });
        if (!confirmed) return;
        setRemovingId(id);
        setError('');
        try {
            const result = await removeParticipant(groupId, id);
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
            {participants.length === 0 ? (
                <p className="text-sm text-muted-foreground">参加者はいません</p>
            ) : (
                <Table headers={['参加者', '操作']}>
                    {participants.map((participant) => (
                        <TableRow key={participant.id}>
                            <TableCell>
                                <p className="font-bold wrap-anywhere">{participant.name}</p>
                                <p className="text-muted-foreground wrap-anywhere">{participant.email}</p>
                                <ParticipantDetailList details={participant.details} />
                            </TableCell>
                            <TableCell className="md:w-px">
                                <Button
                                    variant="danger"
                                    size="xs"
                                    className="-ml-2.5 md:ml-0"
                                    aria-label={`${participant.name} さんを削除`}
                                    disabled={removingId !== null}
                                    onClick={() => void handleRemove(participant)}
                                >
                                    {removingId === participant.id ? '削除中…' : '削除'}
                                </Button>
                            </TableCell>
                        </TableRow>
                    ))}
                </Table>
            )}
        </>
    );
}
