// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import DecideButton from './decideButton';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { SCHEDULE_CHOICES, formatPeriod } from '@/utils/scheduleLabels';

import type { ScheduleParticipant } from '../data';
import type { DecisionWarning, ScheduleCandidate, ScheduleChoice } from '@/utils/schedule';

const CHOICE_COLORS: Record<ScheduleChoice, { symbol: string; bar: string }> = {
    yes: { symbol: 'text-present-ink', bar: 'bg-present' },
    maybe: { symbol: 'text-partial-ink', bar: 'bg-partial' },
    no: { symbol: 'text-absent-ink', bar: 'bg-absent' },
};

/** 候補日ごとの回答の件数と、日程の確定 */
export default function CandidateSummary({
    groupId,
    eventId,
    surveyId,
    candidates,
    participants,
    decidedId,
    canDecide,
    currentPeriod,
}: {
    groupId: string;
    eventId: string;
    surveyId: string;
    /** 候補日と、確定する前に確認が必要な事項 */
    candidates: ReadonlyArray<ScheduleCandidate & { warnings: DecisionWarning[] }>;
    participants: readonly ScheduleParticipant[];
    /** 確定した候補日のID（確定していない場合は null） */
    decidedId: string | null;
    canDecide: boolean;
    /** 現在のイベントの日時の表記 */
    currentPeriod: string;
}) {
    const summaries = candidates.map((candidate) => ({
        candidate,
        groups: SCHEDULE_CHOICES.map((choice) => ({
            ...choice,
            names: participants
                .filter(({ response }) => response?.answers[candidate.id] === choice.value)
                .map(({ name }) => name),
        })),
        unansweredNames: participants
            .filter(({ response }) => !response?.answers[candidate.id])
            .map(({ name }) => name),
    }));
    const mostYes = Math.max(...summaries.map(({ groups }) => groups[0].names.length));

    return (
        <ul className="mt-5 divide-y border-t">
            {summaries.map(({ candidate, groups, unansweredNames }) => {
                const period = formatPeriod(candidate);
                return (
                    <li key={candidate.id} className="py-5 last:pb-0">
                        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
                            <div className="min-w-0 flex-1">
                                <h3 className="flex flex-wrap items-center gap-x-3 gap-y-1 font-bold">
                                    {period}
                                    {candidate.id === decidedId && <Badge tone="blue">確定</Badge>}
                                    {mostYes > 0 && groups[0].names.length === mostYes && (
                                        <Badge tone="green">○が最多</Badge>
                                    )}
                                </h3>
                                <ul className="mt-2 flex flex-wrap items-baseline gap-x-5 gap-y-1 text-sm tabular-nums">
                                    {groups.map(({ value, symbol, label, names }) => (
                                        <li key={value}>
                                            <span
                                                aria-hidden="true"
                                                className={cn('mr-1 text-base font-bold', CHOICE_COLORS[value].symbol)}
                                            >
                                                {symbol}
                                            </span>
                                            <span className="sr-only">{label} </span>
                                            {names.length} 名
                                        </li>
                                    ))}
                                    <li className="text-muted-foreground">未回答 {unansweredNames.length} 名</li>
                                </ul>
                                <div
                                    aria-hidden="true"
                                    className={cn(
                                        'mt-2 flex h-2 max-w-lg gap-0.5 overflow-hidden rounded-sm bg-secondary',
                                        'forced-color-adjust-none',
                                    )}
                                >
                                    {groups.filter(({ names }) => names.length > 0).map(({ value, names }) => (
                                        <div
                                            key={value}
                                            className={CHOICE_COLORS[value].bar}
                                            style={{ width: `${(names.length / participants.length) * 100}%` }}
                                        />
                                    ))}
                                </div>
                            </div>
                            {canDecide && candidate.id !== decidedId && (
                                <DecideButton
                                    groupId={groupId}
                                    eventId={eventId}
                                    surveyId={surveyId}
                                    candidateId={candidate.id}
                                    period={period}
                                    currentPeriod={currentPeriod}
                                    warnings={candidate.warnings}
                                    isChange={decidedId !== null}
                                />
                            )}
                        </div>
                        <details className="mt-3 text-sm">
                            <summary className="text-muted-foreground">回答した人の内訳</summary>
                            <dl className="mt-2 space-y-1.5">
                                {[...groups, { value: 'none', symbol: '', label: '未回答', names: unansweredNames }]
                                    .filter(({ names }) => names.length > 0)
                                    .map(({ value, symbol, label, names }) => (
                                        <div key={value}>
                                            <dt className="inline text-muted-foreground">
                                                {symbol && <span aria-hidden="true">{symbol} </span>}
                                                {label}:{' '}
                                            </dt>
                                            <dd className="inline wrap-anywhere">{names.join('、')}</dd>
                                        </div>
                                    ))}
                            </dl>
                        </details>
                    </li>
                );
            })}
        </ul>
    );
}
