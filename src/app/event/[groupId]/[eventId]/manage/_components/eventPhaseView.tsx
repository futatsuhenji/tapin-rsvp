// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import Link from 'next/link';
import { useEffect, useRef } from 'react';

import { cn } from '@/lib/utils';
import { EVENT_PHASES } from '@/utils/eventPhase';

import type { EventPhase } from '@/utils/eventPhase';


type Task = {
    label: string;
    /** 管理ページ内のリンク先（`/event/:groupId/:eventId` からの相対パス、または同じページ内のアンカー） */
    target?: string;
};

const PHASE_GUIDES: Record<EventPhase, { description: string; tasks: Task[] }> = {
    beforeInvitation: {
        description: '招待メールを送る前の準備を行います。',
        tasks: [
            { label: 'イベントの日時・場所・回答期限を設定する', target: '/manage/event' },
            { label: '参加者を追加する（個別追加・CSVインポート）', target: '#participants' },
            { label: '日時が決まっていない場合は、日程調整で参加者の都合を聞く', target: '/manage/schedule' },
            { label: '一緒に管理する管理者を追加する', target: '/manage/administrators' },
            { label: '招待メールを作成して送信する', target: '/manage/invitation' },
        ],
    },
    accepting: {
        description: '参加者からの出欠の回答を受け付けています。',
        tasks: [
            { label: '回答状況・招待メールの開封状況を確認する', target: '#participants' },
            { label: '参加者を追加する（追加した参加者には招待メールが自動で送信されます）', target: '#participants' },
            { label: '未回答の参加者にリマインドを送る', target: '/manage/reminder' },
            { label: '参加者へお知らせを送る', target: '/manage/mailsend' },
            { label: '会費を設定する', target: '#fees' },
        ],
    },
    closed: {
        description: '回答期限を過ぎました。参加人数を確定し、当日の準備を進めます。',
        tasks: [
            { label: '最終的な参加人数を確認する', target: '#participants' },
            { label: '会費を設定する', target: '#fees' },
            { label: '参加予定者へ案内を送る', target: '/manage/mailsend' },
        ],
    },
    upcoming: {
        description: 'まもなく開催です。当日の受付の準備をしましょう。',
        tasks: [
            { label: '当日の受付・会費徴収の画面を確認する', target: '/manage/receptions' },
            { label: '参加予定者へ最終案内を送る', target: '/manage/mailsend' },
            { label: '会費の設定を確認する', target: '#fees' },
        ],
    },
    ongoing: {
        description: 'イベントを開催中です。',
        tasks: [
            { label: '受付・会費の徴収を行う', target: '/manage/receptions' },
            { label: '当日参加の方に参加登録ページを案内する', target: '/register' },
        ],
    },
    finished: {
        description: 'イベントが終了しました。',
        tasks: [
            { label: '参加者へお礼のメールを送る', target: '/manage/mailsend' },
            { label: '会費の未収がないか確認する', target: '/manage/receptions' },
        ],
    },
};


function toHref(target: string, groupId: string, eventId: string): string {
    return target.startsWith('#') ? target : `/event/${groupId}/${eventId}${target}`;
}


/**
 * イベントのフェーズを示し、表示するフェーズを切り替えるステッパー。
 */
export function EventPhaseNavigator({ current, selected, onSelect }: {
    current: EventPhase;
    selected: EventPhase;
    onSelect: (phase: EventPhase) => void;
}) {
    const currentIndex = EVENT_PHASES.findIndex((phase) => phase.key === current);

    // 狭い画面でも、現在のフェーズが見えるようにする
    const scrollerReference = useRef<HTMLElement>(null);
    useEffect(() => {
        const scroller = scrollerReference.current;
        const step = scroller?.querySelector<HTMLElement>('[aria-current="step"]');
        if (scroller && step) scroller.scrollLeft = step.offsetLeft - (scroller.clientWidth - step.offsetWidth) / 2;
    }, [current]);

    return (
        <nav
            ref={scrollerReference}
            aria-label="イベントのフェーズ"
            className="relative overflow-x-auto rounded-t-lg border bg-card"
        >
            <ol className="flex min-w-max">
                {EVENT_PHASES.map((phase, index) => {
                    const isSelected = phase.key === selected;
                    const isCurrent = phase.key === current;
                    return (
                        <li key={phase.key} className="flex-1">
                            <button
                                type="button"
                                onClick={() => onSelect(phase.key)}
                                aria-current={isCurrent ? 'step' : undefined}
                                aria-pressed={isSelected}
                                className={cn(
                                    'flex min-h-12 w-full items-center justify-center gap-2 px-4 text-sm whitespace-nowrap',
                                    'outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset',
                                    isSelected ? 'bg-accent font-bold text-accent-foreground' : 'hover:bg-muted',
                                    index < currentIndex && !isSelected && 'text-muted-foreground',
                                )}
                            >
                                {phase.label}
                                {isCurrent && (
                                    <span className="rounded-sm bg-primary px-1.5 py-0.5 text-xs font-bold text-primary-foreground">
                                        現在
                                    </span>
                                )}
                            </button>
                        </li>
                    );
                })}
            </ol>
        </nav>
    );
}


/**
 * 選択中のフェーズで行うことの案内（ステッパーの下につなげて表示する）。
 */
export function PhaseGuide({ phase, groupId, eventId }: { phase: EventPhase; groupId: string; eventId: string }) {
    const guide = PHASE_GUIDES[phase];
    const label = EVENT_PHASES.find((item) => item.key === phase)?.label;
    return (
        <div className="rounded-b-lg border border-t-0 bg-card p-5 sm:px-6">
            <h2 className="font-bold">{label}にやること</h2>
            <p className="mt-1 text-sm text-muted-foreground">{guide.description}</p>
            <ul className="mt-3 grid list-disc gap-x-10 gap-y-2 pl-5 text-sm leading-relaxed marker:text-muted-foreground md:grid-cols-2">
                {guide.tasks.map((task) => (
                    <li key={task.label}>
                        {task.target ? (
                            <Link
                                href={toHref(task.target, groupId, eventId)}
                                className="text-primary underline decoration-primary/40 underline-offset-4 hover:decoration-primary"
                            >
                                {task.label}
                            </Link>
                        ) : task.label}
                    </li>
                ))}
            </ul>
        </div>
    );
}
