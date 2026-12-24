// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useId, useState } from 'react';

import { confirmEmailChange, requestEmailChange } from '../actions';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/form';
import { Message } from '@/components/ui/message';
import { Modal } from '@/components/ui/modal';

import type { FormEvent } from 'react';

type Draft = {
    email: string;
    code: string;
    /** 確認コードを送信済みか */
    isSent: boolean;
};

/** メールアドレスの表示と変更（新しいアドレスに届く確認コードを入力すると変更される） */
export default function EmailEditor({ email }: { email: string }) {
    const formId = useId();
    // 編集中の内容（ダイアログを閉じている場合は null）
    const [draft, setDraft] = useState<Draft | null>(null);
    const [isBusy, setIsBusy] = useState(false);
    const [isChanged, setIsChanged] = useState(false);
    const [error, setError] = useState('');

    const open = () => {
        setError('');
        setIsChanged(false);
        setDraft({ email: '', code: '', isSent: false });
    };

    const handleSubmit = async (event: FormEvent) => {
        event.preventDefault();
        if (!draft) return;
        setIsBusy(true);
        setError('');
        try {
            const result = draft.isSent
                ? await confirmEmailChange(draft.code)
                : await requestEmailChange(draft.email.trim());
            if (!result.ok) {
                setError(result.message);
            } else if (draft.isSent) {
                setDraft(null);
                setIsChanged(true);
            } else {
                setDraft({ ...draft, isSent: true });
            }
        } catch (e) {
            console.error(e);
            setError(draft.isSent ? 'メールアドレスを変更できませんでした' : '確認コードを送信できませんでした');
        } finally {
            setIsBusy(false);
        }
    };

    return (
        <div>
            <div className="flex items-end gap-2">
                <Field label="メールアドレス" className="min-w-0 flex-1">
                    <Input type="email" value={email} readOnly />
                </Field>
                <Button variant="secondary" aria-label="メールアドレスを変更" onClick={open}>変更</Button>
            </div>
            <div role="status">
                {isChanged && <Message tone="success" className="mt-2">メールアドレスを変更しました</Message>}
            </div>
            {draft && (
                <Modal
                    title="メールアドレスの変更"
                    onDismiss={() => setDraft(null)}
                    footer={(
                        <>
                            <Button variant="secondary" onClick={() => setDraft(null)}>キャンセル</Button>
                            <Button type="submit" form={formId} disabled={isBusy}>
                                {draft.isSent ? '変更する' : '確認コードを送る'}
                            </Button>
                        </>
                    )}
                >
                    <form id={formId} onSubmit={handleSubmit} className="mt-4">
                        {draft.isSent ? (
                            <>
                                <Message tone="muted" className="mb-4 wrap-anywhere">
                                    {draft.email.trim()} に確認コードを送信しました（5分間有効）。
                                </Message>
                                <Field label="確認コード（6桁）">
                                    <Input
                                        type="text"
                                        inputMode="numeric"
                                        autoComplete="one-time-code"
                                        pattern="[0-9]{6}"
                                        maxLength={6}
                                        required
                                        autoFocus
                                        value={draft.code}
                                        onChange={(event) => setDraft({
                                            ...draft,
                                            code: event.target.value.replaceAll(/\D/g, ''),
                                        })}
                                        className="text-center text-2xl tracking-[0.4em] tabular-nums sm:text-2xl"
                                    />
                                </Field>
                            </>
                        ) : (
                            <Field label="新しいメールアドレス">
                                <Input
                                    type="email"
                                    autoComplete="email"
                                    required
                                    autoFocus
                                    value={draft.email}
                                    onChange={(event) => setDraft({ ...draft, email: event.target.value })}
                                />
                            </Field>
                        )}
                    </form>
                    {error && <Message tone="error" className="mt-3">{error}</Message>}
                </Modal>
            )}
        </div>
    );
}
