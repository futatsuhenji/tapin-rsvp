// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import type { ParticipantDetail } from '@/db/schema';

/** 参加者の追加情報の一覧（追加情報がなければ何も表示しない） */
export default function ParticipantDetailList({ details }: { details: readonly ParticipantDetail[] }) {
    if (details.length === 0) return null;
    return (
        <dl className="mt-1 max-w-xs space-y-0.5 text-xs leading-relaxed">
            {details.map(({ label, value }) => (
                <div key={label} className="wrap-anywhere">
                    <dt className="inline text-muted-foreground">{label}: </dt>
                    <dd className="inline whitespace-pre-wrap">{value}</dd>
                </div>
            ))}
        </dl>
    );
}
