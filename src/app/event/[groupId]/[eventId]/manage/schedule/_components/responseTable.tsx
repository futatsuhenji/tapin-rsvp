// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import { Message } from '@/components/ui/message';
import { cn } from '@/lib/utils';
import { SCHEDULE_CHOICES, formatPeriod } from '@/utils/scheduleLabels';

import type { ScheduleParticipant } from '../data';
import type { ScheduleCandidate, ScheduleChoice } from '@/utils/schedule';

const CELL_COLORS: Record<ScheduleChoice, string> = {
    yes: 'bg-present-soft text-present-ink',
    maybe: 'bg-partial-soft text-partial-ink',
    no: 'bg-absent-soft text-absent-ink',
};

const NAME_CELL = 'sticky left-0 z-10 border-r bg-card py-2 pr-3 text-left';

/** 参加者×候補日の回答表（横にスクロールしても、参加者の名前が見える） */
export default function ResponseTable({ candidates, participants, decidedId }: {
    candidates: readonly ScheduleCandidate[];
    participants: readonly ScheduleParticipant[];
    /** 確定した候補日のID（確定していない場合は null） */
    decidedId: string | null;
}) {
    if (participants.length === 0) {
        return <Message tone="muted" className="mt-4">参加者がまだいません。「出欠状況」から追加してください。</Message>;
    }

    return (
        <>
            <p className="mt-4 text-sm text-muted-foreground">
                {SCHEDULE_CHOICES.map(({ symbol, label }) => `${symbol} ${label}`).join('　')}
            </p>
            <div
                role="region"
                aria-label="回答表"
                // キーボードでも横にスクロールできるようにする
                tabIndex={0}
                className={cn(
                    'relative mt-3 max-h-[70vh] overflow-auto border-t',
                    'outline-none focus-visible:ring-2 focus-visible:ring-ring',
                )}
            >
                <table className="w-full border-separate border-spacing-0 text-sm [&_tr>*]:border-b">
                    <thead>
                        <tr>
                            <th scope="col" className={cn(NAME_CELL, 'top-0 z-20 text-xs')}>参加者</th>
                            {candidates.map((candidate) => (
                                <th
                                    key={candidate.id}
                                    scope="col"
                                    className="sticky top-0 min-w-24 border-r bg-card p-2 text-xs leading-relaxed"
                                >
                                    {formatPeriod(candidate, { year: undefined, month: 'numeric' })}
                                    {candidate.id === decidedId && (
                                        <span className="block text-opened-ink">確定</span>
                                    )}
                                </th>
                            ))}
                            <th scope="col" className="sticky top-0 min-w-48 bg-card px-3 py-2 text-left text-xs">
                                コメント
                            </th>
                        </tr>
                    </thead>
                    <tbody>
                        {participants.map(({ userId, name, email, response }) => (
                            <tr key={userId}>
                                <th
                                    scope="row"
                                    title={email}
                                    className={cn(NAME_CELL, 'max-w-28 min-w-28 font-normal wrap-anywhere sm:max-w-48')}
                                >
                                    {name}
                                </th>
                                {candidates.map(({ id }) => <AnswerCell key={id} answer={response?.answers[id]} />)}
                                <td className="px-3 py-2 leading-relaxed whitespace-pre-wrap wrap-anywhere">
                                    {response?.comment}
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </>
    );
}

/** 1つの候補日への回答 */
function AnswerCell({ answer }: { answer: ScheduleChoice | undefined }) {
    const choice = SCHEDULE_CHOICES.find(({ value }) => value === answer);
    if (!choice) return <td className="border-r px-2 py-2 text-center text-xs text-muted-foreground">未回答</td>;
    return (
        <td className={cn('border-r px-2 py-2 text-center text-lg leading-tight font-bold', CELL_COLORS[choice.value])}>
            <span aria-hidden="true">{choice.symbol}</span>
            <span className="sr-only">{choice.label}</span>
        </td>
    );
}
