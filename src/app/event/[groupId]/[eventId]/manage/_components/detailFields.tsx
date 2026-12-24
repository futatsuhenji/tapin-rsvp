// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import cuid from 'cuid';
import { X } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/form';

import type { ParticipantDetail } from '@/db/schema';

type NewDetail = ParticipantDetail & { id: string };

/** 編集中の追加情報 */
export type DetailsDraft = {
    /** イベントですでに使われている項目への入力（未入力の項目は含まない） */
    entered: readonly ParticipantDetail[];
    /** 新しく追加した項目 */
    added: readonly NewDetail[];
};

export const EMPTY_DETAILS_DRAFT: DetailsDraft = { entered: [], added: [] };

/** 編集中の内容を、保存する追加情報に変換する（内容が空の項目は、保存時に除かれる） */
export function toDetails(labels: readonly string[], { entered, added }: DetailsDraft): ParticipantDetail[] {
    return [
        ...labels.flatMap((label) => entered.find((detail) => detail.label === label) ?? []),
        ...added.map(({ label, value }) => ({ label, value })),
    ];
}

/** 参加者の追加情報の入力欄（イベントで使われている項目と、新しい項目） */
export default function DetailFields({ labels, draft, onChange }: {
    /** イベントですでに使われている項目名 */
    labels: readonly string[];
    draft: DetailsDraft;
    onChange: (draft: DetailsDraft) => void;
}) {
    const { entered, added } = draft;

    const enter = (label: string, value: string) => onChange({
        ...draft,
        entered: [...entered.filter((detail) => detail.label !== label), { label, value }],
    });
    const changeAdded = (id: string, change: Partial<ParticipantDetail>) => onChange({
        ...draft,
        added: added.map((detail) => (detail.id === id ? { ...detail, ...change } : detail)),
    });

    return (
        <div className="space-y-4">
            {labels.length > 0 && (
                <div className="grid gap-4 sm:grid-cols-2">
                    {labels.map((label) => (
                        <Field key={label} label={label}>
                            <Input
                                value={entered.find((detail) => detail.label === label)?.value ?? ''}
                                onChange={(event) => enter(label, event.target.value)}
                                maxLength={500}
                            />
                        </Field>
                    ))}
                </div>
            )}
            {added.map((detail, index) => (
                <div key={detail.id} className="grid grid-cols-[1fr_1fr_auto] items-end gap-2 sm:gap-4">
                    <Field label="項目名">
                        <Input
                            value={detail.label}
                            onChange={(event) => changeAdded(detail.id, { label: event.target.value })}
                            maxLength={50}
                            required={detail.value.trim() !== ''}
                            placeholder="例: 所属"
                        />
                    </Field>
                    <Field label="内容">
                        <Input
                            value={detail.value}
                            onChange={(event) => changeAdded(detail.id, { value: event.target.value })}
                            maxLength={500}
                        />
                    </Field>
                    <Button
                        variant="danger"
                        size="sm"
                        className="mb-1"
                        aria-label={`追加した項目${index + 1}を取り消す`}
                        onClick={() => onChange({ ...draft, added: added.filter(({ id }) => id !== detail.id) })}
                    >
                        <X aria-hidden="true" className="h-4 w-4" />
                    </Button>
                </div>
            ))}
            <Button
                variant="ghost"
                size="sm"
                onClick={() => onChange({ ...draft, added: [...added, { id: cuid(), label: '', value: '' }] })}
            >
                項目を追加
            </Button>
        </div>
    );
}
