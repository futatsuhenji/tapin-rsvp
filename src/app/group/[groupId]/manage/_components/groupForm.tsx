// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { updateGroup } from '../actions';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Field, Input, Textarea } from '@/components/ui/form';
import { Message } from '@/components/ui/message';

import type { SaveState } from '@/utils/uiState';
import type { FormEvent } from 'react';

/** グループの名前と概要の編集フォーム */
export default function GroupForm({ groupId, initialName, initialDescription }: {
    groupId: string;
    initialName: string;
    initialDescription: string;
}) {
    const router = useRouter();
    const [name, setName] = useState(initialName);
    const [description, setDescription] = useState(initialDescription);
    const [saveState, setSaveState] = useState<SaveState>('idle');

    const handleSubmit = async (event: FormEvent) => {
        event.preventDefault();
        setSaveState('saving');
        try {
            await updateGroup(groupId, name, description);
            setSaveState('saved');
            // 見出しのグループ名にも反映する
            router.refresh();
        } catch (e) {
            console.error(e);
            setSaveState('error');
        }
    };

    return (
        <Card>
            <form onSubmit={handleSubmit} className="space-y-5">
                <Field label="グループ名" required>
                    <Input
                        type="text"
                        required
                        value={name}
                        onChange={(event) => setName(event.target.value)}
                    />
                </Field>
                <Field label="概要">
                    <Textarea
                        value={description}
                        onChange={(event) => setDescription(event.target.value)}
                        rows={3}
                    />
                </Field>
                <div className="flex flex-wrap items-center gap-4">
                    <Button type="submit" disabled={saveState === 'saving'}>
                        {saveState === 'saving' ? '保存中…' : '変更を保存'}
                    </Button>
                    <div role="status">
                        {saveState === 'saved' && <Message tone="success">保存しました</Message>}
                        {saveState === 'error' && <Message tone="error">保存できませんでした</Message>}
                    </div>
                </div>
            </form>
        </Card>
    );
}
