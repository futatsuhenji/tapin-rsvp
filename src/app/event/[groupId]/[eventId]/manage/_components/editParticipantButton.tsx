// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useId, useState } from 'react';

import { updateMember } from '../actions';
import type { Attendee } from '../actions';
import { sendInvitation } from '../invitation/actions';
import DetailFields, { toDetails } from './detailFields';
import type { DetailsDraft } from './detailFields';
import { Button } from '@/components/ui/button';
import { Checkbox, Field, Input } from '@/components/ui/form';
import { Message } from '@/components/ui/message';
import { Modal } from '@/components/ui/modal';
import { AttendanceType } from '@/db/enums';

import type { FormEvent } from 'react';

type Draft = {
    email: string;
    /** メールアドレスを変更した場合に、招待メールを送信するか */
    resend: boolean;
    details: DetailsDraft;
};

/** 参加者のメールアドレスと追加情報を編集するボタン（ダイアログを開く） */
export default function EditParticipantButton({ groupId, eventId, attendee, detailLabels, mailSent, onInvitationError }: {
    groupId: string;
    eventId: string;
    attendee: Attendee;
    /** イベントの参加者の追加情報に使われている項目名 */
    detailLabels: readonly string[];
    /** 招待メールを送信済みか */
    mailSent: boolean;
    /** 保存後の招待メールの送信に失敗したときの処理（保存するとこのボタンは作り直されるため、親で表示する） */
    onInvitationError: (message: string) => void;
}) {
    const formId = useId();
    // 編集中の内容（ダイアログを閉じている場合は null）
    const [draft, setDraft] = useState<Draft | null>(null);
    const [isSaving, setIsSaving] = useState(false);
    const [error, setError] = useState('');

    const isEmailChanged = draft !== null
        && draft.email.trim().toLowerCase() !== (attendee.email ?? '').toLowerCase();

    const open = () => {
        setError('');
        setDraft({
            email: attendee.email ?? '',
            resend: attendee.status === AttendanceType.UNANSWERED,
            details: { entered: attendee.details, added: [] },
        });
    };

    const resendInvitation = async (userId: string) => {
        const message = 'メールアドレスを変更しましたが、招待メールを送信できませんでした';
        try {
            const result = await sendInvitation(groupId, eventId, userId);
            if (!result.ok) onInvitationError(`${message}（${result.message}）`);
        } catch (e) {
            console.error(e);
            onInvitationError(message);
        }
    };

    const handleSubmit = async (event: FormEvent) => {
        event.preventDefault();
        if (!draft) return;
        setIsSaving(true);
        setError('');
        try {
            const result = await updateMember(groupId, eventId, attendee.id, {
                email: draft.email.trim(),
                details: toDetails(detailLabels, draft.details),
            });
            if (!result.ok) {
                setError(result.message);
                return;
            }
            if (isEmailChanged && mailSent && draft.resend) await resendInvitation(result.data);
            setDraft(null);
        } catch (e) {
            console.error(e);
            setError('保存に失敗しました');
        } finally {
            setIsSaving(false);
        }
    };

    return (
        <>
            <Button variant="ghost" size="xs" aria-label={`${attendee.name} さんの情報を編集`} onClick={open}>
                編集
            </Button>
            {draft && (
                <Modal
                    title={`${attendee.name} さんの情報`}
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
                    <form id={formId} onSubmit={handleSubmit} className="mt-4 max-h-[60vh] space-y-4 overflow-y-auto p-1">
                        <div>
                            <Field label="メールアドレス" required>
                                <Input
                                    type="email"
                                    required
                                    value={draft.email}
                                    onChange={(event) => setDraft({ ...draft, email: event.target.value })}
                                />
                            </Field>
                            {isEmailChanged && mailSent && (
                                <Checkbox
                                    className="mt-2"
                                    checked={draft.resend}
                                    onChange={(event) => setDraft({ ...draft, resend: event.target.checked })}
                                >
                                    変更後のアドレスに招待メールを送信する
                                </Checkbox>
                            )}
                        </div>
                        <DetailFields
                            labels={detailLabels}
                            draft={draft.details}
                            onChange={(details) => setDraft({ ...draft, details })}
                        />
                    </form>
                    {error && <Message tone="error" className="mt-3">{error}</Message>}
                </Modal>
            )}
        </>
    );
}
