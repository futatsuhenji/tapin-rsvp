'use client';

import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Field, Input } from '@/components/ui/form';

import type { JSX } from 'react';

type Properties = {
    email: string;
    name: string;
    onProfileUpdate: (name: string) => Promise<void>;
};

export default function ProfileEditor({ email, name, onProfileUpdate }: Properties): JSX.Element {
    const [nameInput, setNameInput] = useState<string | undefined>();
    const [isSaving, setIsSaving] = useState(false);
    return (
        <form
            onSubmit={async (event) => {
                event.preventDefault();
                setIsSaving(true);
                if (nameInput) {
                    await onProfileUpdate(nameInput);
                }
                setNameInput(undefined);
                setIsSaving(false);
                alert('変更を保存しました。'); // TODO: 置き換える
                globalThis.location.reload();
            }}
        >
            <Card className="space-y-4">
                <Field label="メールアドレス">
                    <Input type="email" value={email} readOnly />
                </Field>
                <Field label="表示名" hint="参加者一覧やメールに表示される名前です。">
                    <Input
                        type="text"
                        value={nameInput ?? name}
                        onChange={(event) => setNameInput(event.target.value)}
                        placeholder="例: 山田 太郎"
                    />
                </Field>
                <div className="flex justify-end">
                    <Button type="submit" disabled={isSaving}>{isSaving ? '保存中…' : '変更を保存'}</Button>
                </div>
            </Card>
        </form>
    );
}
