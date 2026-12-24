// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useState } from 'react';

import { cancelReminderSchedule, createReminderSchedule } from '../actions';
import { useDialogs } from '@/components/dialogProvider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { Field, Input, Select, Textarea } from '@/components/ui/form';
import { Alert, Message } from '@/components/ui/message';
import { formatDateTime, parseDateTimeInputValue } from '@/utils/dateTime';
import { REMINDER_OFFSETS } from '@/utils/reminderTiming';

import type { ReminderScheduleItem } from '../actions';
import type { ReminderScheduleStatus } from '@/db/enums';
import type { ComponentProps, FormEvent } from 'react';

/** 送信時期の選択肢のうち、日時を直接指定するもの */
const CUSTOM_TIMING = 'custom';

/** 回答期限が設定されている場合の、送信時期の初期値（1日前） */
const DEFAULT_TIMING = String(60 * 24);

const STATUS_BADGES: Record<ReminderScheduleStatus, { label: string; tone: ComponentProps<typeof Badge>['tone'] }> = {
    PENDING: { label: '送信待ち', tone: 'blue' },
    SENDING: { label: '送信中', tone: 'amber' },
    SENT: { label: '送信済み', tone: 'green' },
    FAILED: { label: '送信失敗', tone: 'red' },
    SKIPPED: { label: '送信なし', tone: 'gray' },
};

function describeResult({ status, sentCount, failedCount, reason }: ReminderScheduleItem): string | null {
    if (status !== 'SENT') return reason;
    return failedCount > 0 ? `${sentCount}名に送信（${failedCount}件は送信に失敗）` : `${sentCount}名に送信`;
}

/** 自動リマインドの登録フォームと一覧 */
export default function ReminderScheduleManager({ groupId, eventId, registrationEndsAt, schedules }: {
    groupId: string;
    eventId: string;
    registrationEndsAt: string | null;
    schedules: readonly ReminderScheduleItem[];
}) {
    const [timing, setTiming] = useState(registrationEndsAt ? DEFAULT_TIMING : CUSTOM_TIMING);
    const { confirm } = useDialogs();
    const [scheduledAt, setScheduledAt] = useState(''); // datetime-local string
    const [message, setMessage] = useState('');
    const [isBusy, setIsBusy] = useState(false);
    const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);

    const isCustom = timing === CUSTOM_TIMING;

    const handleCreate = async (event: FormEvent) => {
        event.preventDefault();
        const customDate = parseDateTimeInputValue(scheduledAt);
        if (isCustom && !customDate) {
            setResult({ ok: false, message: '送信日時を入力してください' });
            return;
        }
        setIsBusy(true);
        setResult(null);
        try {
            const response = await createReminderSchedule(
                groupId,
                eventId,
                isCustom && customDate
                    ? { type: 'dateTime', scheduledAt: customDate.toISOString() }
                    : { type: 'beforeDeadline', offsetMinutes: Number(timing) },
                message.trim() || undefined,
            );
            setResult({ ok: response.ok, message: response.ok ? '自動リマインドを登録しました' : response.message });
            if (response.ok) {
                setScheduledAt('');
                setMessage('');
            }
        } catch (e) {
            console.error(e);
            setResult({ ok: false, message: '登録に失敗しました' });
        } finally {
            setIsBusy(false);
        }
    };

    const handleCancel = async (schedule: ReminderScheduleItem) => {
        const confirmed = await confirm({
            title: `${formatDateTime(schedule.sendsAt)} の自動リマインドを取り消しますか？`,
            confirmLabel: '取り消す',
            isDanger: true,
        });
        if (!confirmed) return;
        setIsBusy(true);
        setResult(null);
        try {
            const response = await cancelReminderSchedule(groupId, eventId, schedule.id);
            setResult({ ok: response.ok, message: response.ok ? '自動リマインドを取り消しました' : response.message });
        } catch (e) {
            console.error(e);
            setResult({ ok: false, message: '取り消しに失敗しました' });
        } finally {
            setIsBusy(false);
        }
    };

    return (
        <Card as="section">
            <CardHeader
                title="自動で送信"
                description="指定した時期に、その時点で未回答の参加者へ自動でメールを送ります。複数の時期を登録できます。"
            />

            {schedules.length > 0 && (
                <ul className="mt-4 divide-y border-y">
                    {schedules.map((schedule) => {
                        const badge = STATUS_BADGES[schedule.status];
                        const timingLabel = REMINDER_OFFSETS.find(({ minutes }) => minutes === schedule.offsetMinutes)?.label;
                        const description = describeResult(schedule);
                        return (
                            <li key={schedule.id} className="flex items-center justify-between gap-4 py-3">
                                <div className="min-w-0">
                                    <p className="font-bold">
                                        {formatDateTime(schedule.sendsAt)}
                                        <Badge tone={badge.tone} className="ml-2">{badge.label}</Badge>
                                    </p>
                                    {timingLabel && <p className="text-sm text-muted-foreground">{timingLabel}</p>}
                                    {description && <p className="text-sm text-muted-foreground">{description}</p>}
                                    {schedule.message && (
                                        <p className="mt-1 line-clamp-2 text-sm whitespace-pre-wrap wrap-anywhere">{schedule.message}</p>
                                    )}
                                </div>
                                {schedule.status === 'PENDING' && (
                                    <Button
                                        variant="danger"
                                        size="xs"
                                        aria-label={`${formatDateTime(schedule.sendsAt)} の自動リマインドを取り消す`}
                                        onClick={() => void handleCancel(schedule)}
                                        disabled={isBusy}
                                    >
                                        取り消す
                                    </Button>
                                )}
                            </li>
                        );
                    })}
                </ul>
            )}

            <form onSubmit={handleCreate} className="mt-6 space-y-5">
                <div className="grid gap-5 sm:grid-cols-2">
                    <Field
                        label="送信時期"
                        hint={registrationEndsAt
                            ? '回答期限を変更すると、「回答期限の〜前」の送信日時も変わります。'
                            : '回答期限を設定すると、「回答期限の1日前」なども選べます。'}
                    >
                        <Select value={timing} onChange={(event) => setTiming(event.target.value)} disabled={isBusy}>
                            {REMINDER_OFFSETS.map(({ minutes, label }) => (
                                <option key={minutes} value={minutes} disabled={!registrationEndsAt}>{label}</option>
                            ))}
                            <option value={CUSTOM_TIMING}>日時を指定</option>
                        </Select>
                    </Field>
                    {isCustom && (
                        <Field label="送信日時" required>
                            <Input
                                type="datetime-local"
                                required
                                value={scheduledAt}
                                onChange={(event) => setScheduledAt(event.target.value)}
                                disabled={isBusy}
                            />
                        </Field>
                    )}
                </div>
                <Field label="追加メッセージ（任意）">
                    <Textarea
                        value={message}
                        onChange={(event) => setMessage(event.target.value)}
                        rows={3}
                        maxLength={2000}
                        disabled={isBusy}
                    />
                </Field>
                {result && (result.ok
                    ? <Message tone="success" role="status">{result.message}</Message>
                    : <Alert tone="error">{result.message}</Alert>)}
                <Button type="submit" disabled={isBusy}>{isBusy ? '処理中…' : '自動リマインドを登録'}</Button>
            </form>
        </Card>
    );
}
