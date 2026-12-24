// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useId, useState } from 'react';

import { updateMemberDetails } from '../actions';
import type { Attendee } from '../actions';
import DetailFields, { toDetails } from './detailFields';
import type { DetailsDraft } from './detailFields';
import { Button } from '@/components/ui/button';
import { Message } from '@/components/ui/message';
import { Modal } from '@/components/ui/modal';

import type { FormEvent } from 'react';

/** 参加者の追加情報を編集するボタン（ダイアログを開く） */
export default function EditDetailsButton({ groupId, eventId, attendee, detailLabels }: {
    groupId: string;
    eventId: string;
    attendee: Attendee;
    /** イベントの参加者の追加情報に使われている項目名 */
    detailLabels: readonly string[];
}) {
    const formId = useId();
    // 編集中の内容（ダイアログを閉じている場合は null）
    const [draft, setDraft] = useState<DetailsDraft | null>(null);
    const [isSaving, setIsSaving] = useState(false);
    const [error, setError] = useState('');

    const open = () => {
        setError('');
        setDraft({ entered: attendee.details, added: [] });
    };

    const handleSubmit = async (event: FormEvent) => {
        event.preventDefault();
        if (!draft) return;
        setIsSaving(true);
        setError('');
        try {
            const result = await updateMemberDetails(groupId, eventId, attendee.id, toDetails(detailLabels, draft));
            if (result.ok) setDraft(null);
            else setError(result.message);
        } catch (e) {
            console.error(e);
            setError('保存に失敗しました');
        } finally {
            setIsSaving(false);
        }
    };

    return (
        <>
            <Button variant="ghost" size="xs" aria-label={`${attendee.name} さんの追加情報を編集`} onClick={open}>
                編集
            </Button>
            {draft && (
                <Modal
                    title={`${attendee.name} さんの追加情報`}
                    onDismiss={() => setDraft(null)}
                    footer={(
                        <>
                            <Button variant="secondary" onClick={() => setDraft(null)}>キャンセル</Button>
                            <Button type="submit" form={formId} disabled={isSaving}>
                                {isSaving ? '保存中…' : '保存する'}
                            </Button>
                        </>
                    )}
                >
                    <form id={formId} onSubmit={handleSubmit} className="mt-4 max-h-[60vh] overflow-y-auto p-1">
                        <DetailFields labels={detailLabels} draft={draft} onChange={setDraft} />
                    </form>
                    {error && <Message tone="error" className="mt-3">{error}</Message>}
                </Modal>
            )}
        </>
    );
}
