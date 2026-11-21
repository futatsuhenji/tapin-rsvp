// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import Link from 'next/link';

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
            { label: '一緒に管理する管理者を追加する', target: '/manage/administrators' },
            { label: '招待メールを作成して送信する', target: '/manage/invitation' },
        ],
    },
    accepting: {
        description: '参加者からの出欠の回答を受け付けています。',
        tasks: [
            { label: '回答状況・招待メールの開封状況を確認する', target: '#participants' },
            { label: '参加者を追加する（追加した参加者には招待メールが自動で送信されます）', target: '#participants' },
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
    return (
        <nav aria-label="イベントのフェーズ" className="overflow-x-auto">
            <ol className="flex min-w-max gap-2">
                {EVENT_PHASES.map((phase, index) => {
                    const isSelected = phase.key === selected;
                    const isCurrent = phase.key === current;
                    return (
                        <li key={phase.key}>
                            <button
                                type="button"
                                onClick={() => onSelect(phase.key)}
                                aria-current={isCurrent ? 'step' : undefined}
                                aria-pressed={isSelected}
                                className={[
                                    'flex items-center gap-2 rounded-full border px-3 py-1.5',
                                    'text-sm font-medium transition',
                                    isSelected
                                        ? 'border-blue-600 bg-blue-600 text-white'
                                        : 'border-gray-200 bg-white text-gray-700 hover:border-gray-300',
                                ].join(' ')}
                            >
                                <span className="text-xs opacity-70">{index + 1}</span>
                                {phase.label}
                                {isCurrent && (
                                    <span
                                        className={[
                                            'rounded-full px-2 text-xs',
                                            isSelected ? 'bg-white/20 text-white' : 'bg-blue-50 text-blue-700',
                                        ].join(' ')}
                                    >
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
 * 選択中のフェーズで行うことを案内するカード。
 */
export function PhaseGuide({ phase, groupId, eventId }: { phase: EventPhase; groupId: string; eventId: string }) {
    const guide = PHASE_GUIDES[phase];
    const label = EVENT_PHASES.find((item) => item.key === phase)?.label;
    return (
        <section className="rounded-lg border border-blue-100 bg-blue-50 p-5">
            <h2 className="text-base font-semibold text-blue-900">{label}にやること</h2>
            <p className="mt-1 text-sm text-blue-900/80">{guide.description}</p>
            <ul className="mt-3 space-y-1.5 text-sm">
                {guide.tasks.map((task) => (
                    <li key={task.label} className="flex items-start gap-2 text-gray-800">
                        <span aria-hidden="true" className="mt-0.5 text-blue-600">✓</span>
                        {task.target ? (
                            <Link
                                href={toHref(task.target, groupId, eventId)}
                                className="text-blue-700 underline-offset-2 hover:underline"
                            >
                                {task.label}
                            </Link>
                        ) : (
                            <span>{task.label}</span>
                        )}
                    </li>
                ))}
            </ul>
        </section>
    );
}
