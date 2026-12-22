// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { FormEvent, useState } from 'react';
import { useRouter } from 'next/navigation';

import { Button } from '@/components/ui/button';
import { Field, Input, Textarea } from '@/components/ui/form';
import { Alert, Message } from '@/components/ui/message';

import type { SaveState } from '@/utils/uiState';

type Properties = {
    ownerId: string | null;
    onGroupCreate: (name: string, description: string) => Promise<string>;
};

export default function GroupCreateForm({ ownerId, onGroupCreate }: Properties) {
    const router = useRouter();
    const [name, setName] = useState('');
    const [description, setDescription] = useState('');
    const [saveState, setSaveState] = useState<SaveState>('idle');

    const handleSubmit = async (event: FormEvent) => {
        event.preventDefault();
        if (!ownerId) return;
        if (!name.trim()) return;

        setSaveState('saving');
        try {
            const created = await onGroupCreate(name, description);
            router.push(`/group/${created}/manage`);
        } catch (e) {
            console.error(e);
            setSaveState('error');
        } finally {
            setTimeout(() => setSaveState('idle'), 1200);
        }
    };

    if (!ownerId) {
        return <Alert tone="error">ログインしてからグループを作成してください。</Alert>;
    }

    return (
        <form onSubmit={handleSubmit} className="space-y-4">
            <Field label="グループ名">
                <Input
                    type="text"
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    required
                    placeholder="例: サークルA"
                />
            </Field>
            <Field label="概要 (任意)">
                <Textarea
                    value={description}
                    onChange={(event) => setDescription(event.target.value)}
                    rows={3}
                    placeholder="グループの紹介や目的"
                />
            </Field>
            <Button type="submit" disabled={saveState === 'saving'}>
                {saveState === 'saving' ? '作成中…' : '作成する'}
            </Button>
            {saveState === 'error' && <Message tone="error">グループの作成に失敗しました</Message>}
        </form>
    );
}
