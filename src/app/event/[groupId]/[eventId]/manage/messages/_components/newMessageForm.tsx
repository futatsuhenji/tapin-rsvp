// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { Field, Select } from '@/components/ui/form';

import type { FormEvent } from 'react';

/** 新しいメッセージを送る参加者を選ぶフォーム */
export default function NewMessageForm({ basePath, participants }: {
    /** メッセージの一覧のパス */
    basePath: string;
    participants: ReadonlyArray<{ id: string; name: string; email: string }>;
}) {
    const router = useRouter();
    const [userId, setUserId] = useState('');

    const handleSubmit = (event: FormEvent) => {
        event.preventDefault();
        if (userId) router.push(`${basePath}/${userId}`);
    };

    return (
        <form onSubmit={handleSubmit} className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end">
            <Field label="宛先" className="min-w-0 flex-1">
                <Select value={userId} onChange={(event) => setUserId(event.target.value)}>
                    <option value="">参加者を選択</option>
                    {participants.map(({ id, name, email }) => (
                        <option key={id} value={id}>{name === email ? email : `${name}（${email}）`}</option>
                    ))}
                </Select>
            </Field>
            <Button type="submit" variant="secondary" disabled={!userId}>メッセージを書く</Button>
        </form>
    );
}
