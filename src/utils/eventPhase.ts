// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

/** イベントの進行状況（フェーズ） */
export type EventPhase = 'beforeInvitation' | 'accepting' | 'closed' | 'upcoming' | 'ongoing' | 'finished';

/** フェーズの一覧（進行順） */
export const EVENT_PHASES: ReadonlyArray<{ key: EventPhase; label: string }> = [
    { key: 'beforeInvitation', label: '招待前' },
    { key: 'accepting', label: '出欠受付中' },
    { key: 'closed', label: '出欠締切後' },
    { key: 'upcoming', label: '開催前' },
    { key: 'ongoing', label: '開催中' },
    { key: 'finished', label: '開催後' },
];

/** 「開催前」とみなす、開始日時までの時間（ミリ秒） */
const UPCOMING_WINDOW_MS = 1000 * 60 * 60 * 24;

/** 終了日時が未設定の場合に「開催中」とみなす、開始日時からの時間（ミリ秒） */
const DEFAULT_DURATION_MS = 1000 * 60 * 60 * 24;

type DateInput = Date | string | null | undefined;

function toTime(value: DateInput): number | null {
    if (!value) return null;
    const time = new Date(value).getTime();
    return Number.isNaN(time) ? null : time;
}


/**
 * イベントの状態から現在のフェーズを判定する。
 *
 * - 開催後: 終了日時を過ぎた（終了日時が未設定の場合は開始から24時間経過した）
 * - 開催中: 開始日時を過ぎた
 * - 招待前: 招待メールをまだ送信していない
 * - 開催前: 開始日時まで24時間を切った
 * - 出欠締切後: 回答期限を過ぎた
 * - 出欠受付中: 上記のいずれでもない
 *
 * @param event - イベントの状態
 * @param now - 判定の基準とする日時
 * @returns フェーズ
 */
export function getEventPhase(
    event: { mailSent: boolean; registrationEndsAt?: DateInput; startsAt?: DateInput; endsAt?: DateInput },
    now: Date = new Date(),
): EventPhase {
    const current = now.getTime();
    const startsAt = toTime(event.startsAt);
    const endsAt = toTime(event.endsAt) ?? (startsAt === null ? null : startsAt + DEFAULT_DURATION_MS);
    const registrationEndsAt = toTime(event.registrationEndsAt);

    if (endsAt !== null && current >= endsAt) return 'finished';
    if (startsAt !== null && current >= startsAt) return 'ongoing';
    if (!event.mailSent) return 'beforeInvitation';
    if (startsAt !== null && current >= startsAt - UPCOMING_WINDOW_MS) return 'upcoming';
    if (registrationEndsAt !== null && current >= registrationEndsAt) return 'closed';
    return 'accepting';
}
