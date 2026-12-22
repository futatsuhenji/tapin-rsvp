'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { Field, Input } from '@/components/ui/form';
import { Message } from '@/components/ui/message';

import type { SaveState } from '@/utils/uiState';
import type { FormEvent, JSX } from 'react';

type Properties = {
    email: string;
    name: string;
    onProfileUpdate: (name: string) => Promise<void>;
};

export default function ProfileEditor({ email, name, onProfileUpdate }: Properties): JSX.Element {
    const router = useRouter();
    const [nameInput, setNameInput] = useState(name);
    const [saveState, setSaveState] = useState<SaveState>('idle');

    const handleSubmit = async (event: FormEvent) => {
        event.preventDefault();
        if (!nameInput.trim()) return;
        setSaveState('saving');
        try {
            await onProfileUpdate(nameInput);
            setSaveState('saved');
            router.refresh();
        } catch (e) {
            console.error(e);
            setSaveState('error');
        }
    };

    return (
        <Card as="section">
            <CardHeader title="プロフィール" />
            <form onSubmit={handleSubmit} className="mt-5 space-y-5">
                <Field label="メールアドレス">
                    <Input type="email" value={email} readOnly />
                </Field>
                <Field label="表示名" required hint="参加者一覧やメールに表示される名前です。">
                    <Input
                        type="text"
                        autoComplete="name"
                        required
                        value={nameInput}
                        onChange={(event) => {
                            setNameInput(event.target.value);
                            setSaveState('idle');
                        }}
                        placeholder="例: 山田 太郎"
                    />
                </Field>
                <div className="flex flex-wrap items-center gap-4">
                    <Button type="submit" disabled={saveState === 'saving' || !nameInput.trim() || nameInput === name}>
                        {saveState === 'saving' ? '保存中…' : '変更を保存'}
                    </Button>
                    <div role="status">
                        {saveState === 'saved' && <Message tone="success">変更を保存しました</Message>}
                        {saveState === 'error' && <Message tone="error">変更を保存できませんでした</Message>}
                    </div>
                </div>
            </form>
        </Card>
    );
}
