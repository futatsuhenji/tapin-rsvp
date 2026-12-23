// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useMemo, useState } from 'react';

import { updateReceptionInList } from '../actions';
import type { Attendee, AttendanceStatus } from '../actions';
import QrCheckinPanel from './qrCheckinPanel';
import { AttendanceBadge, Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, EmptyState } from '@/components/ui/card';
import { Field, Input } from '@/components/ui/form';
import { Alert, Message } from '@/components/ui/message';
import { Modal } from '@/components/ui/modal';
import { Table, TableCell, TableRow } from '@/components/ui/table';
import { ATTENDANCE_LABELS } from '@/utils/attendanceLabels';
import { formatDateTime } from '@/utils/dateTime';

type CheckFilter = 'all' | 'checked' | 'pending';

type ResponseFilter = 'all' | AttendanceStatus;

const CHECK_FILTER_OPTIONS: ReadonlyArray<{ value: CheckFilter; label: string }> = [
    { value: 'all', label: 'すべて' },
    { value: 'checked', label: '受付済み' },
    { value: 'pending', label: '未受付' },
];

const RESPONSE_FILTER_OPTIONS: ReadonlyArray<{ value: ResponseFilter; label: string }> = [
    { value: 'all', label: 'すべて' },
    ...(Object.keys(ATTENDANCE_LABELS) as AttendanceStatus[])
        .map((value) => ({ value, label: ATTENDANCE_LABELS[value] })),
];

/** QRコードまたは一覧からの受付と、会費の徴収 */
export default function ReceptionManager({ groupId, eventId, attendees, canEdit }: {
    groupId: string;
    eventId: string;
    attendees: readonly Attendee[];
    /** 受付と会費の徴収ができるか（できない場合は閲覧のみ） */
    canEdit: boolean;
}) {
    const [searchText, setSearchText] = useState('');
    const [checkFilter, setCheckFilter] = useState<CheckFilter>('all');
    const [responseFilter, setResponseFilter] = useState<ResponseFilter>('all');
    const [updatingId, setUpdatingId] = useState<string | null>(null);
    const [payingId, setPayingId] = useState<string | null>(null);
    const [partialEditingId, setPartialEditingId] = useState<string | null>(null);
    const [partialInputs, setPartialInputs] = useState<Record<string, string>>({});
    const [partialErrors, setPartialErrors] = useState<Record<string, string>>({});
    const [confirming, setConfirming] = useState<{ attendee: Attendee; amount: number; label: string } | null>(null);
    const [actionResult, setActionResult] = useState<{ ok: boolean; message: string } | null>(null);

    const filteredAttendees = useMemo(() => {
        const keyword = searchText.trim().toLowerCase();
        return attendees.filter((attendee) => {
            const matchesKeyword = keyword.length === 0
                || attendee.name.toLowerCase().includes(keyword)
                || attendee.email?.toLowerCase().includes(keyword);
            const matchesCheck = checkFilter === 'all'
                || (checkFilter === 'checked' ? attendee.isRecepted : !attendee.isRecepted);
            const matchesResponse = responseFilter === 'all'
                ? true
                : attendee.response === responseFilter;
            return matchesKeyword && matchesCheck && matchesResponse;
        });
    }, [attendees, checkFilter, responseFilter, searchText]);

    const submitPayment = async (attendee: Attendee, amount: number, message: { success: string }) => {
        if (attendee.feeAmount === null && amount > 0) {
            setPartialErrors((previous) => ({ ...previous, [attendee.id]: '会費が未設定です' }));
            return;
        }
        if (amount < 0) {
            setPartialErrors((previous) => ({ ...previous, [attendee.id]: '0以上の数値を入力してください' }));
            return;
        }
        if (attendee.feeAmount !== null && amount > attendee.feeAmount) {
            setPartialErrors((previous) => ({ ...previous, [attendee.id]: '設定された会費を超えています' }));
            return;
        }

        setPayingId(attendee.id);
        setActionResult(null);
        setPartialErrors((previous) => ({ ...previous, [attendee.id]: '' }));
        try {
            const result = await updateReceptionInList(groupId, eventId, {
                userId: attendee.id,
                receipted: amount,
                amount: attendee.feeAmount ?? undefined,
            });

            if (!result.ok) {
                setActionResult({ ok: false, message: result.message });
                return;
            }

            setActionResult({ ok: true, message: message.success });
            setPartialEditingId(null);
            setConfirming(null);
        } catch (e) {
            console.error(e);
            setActionResult({ ok: false, message: '会費の更新に失敗しました' });
        } finally {
            setPayingId(null);
        }
    };

    const toggleReception = async (attendeeId: string, next: boolean) => {
        setUpdatingId(attendeeId);
        setActionResult(null);
        try {
            const result = await updateReceptionInList(groupId, eventId, { userId: attendeeId, isRecepted: next });

            if (!result.ok) {
                setActionResult({ ok: false, message: result.message });
                return;
            }

            setActionResult({ ok: true, message: `${result.data.name} さん${next ? 'を受付済みにしました' : 'の受付を取り消しました'}` });
        } catch (e) {
            console.error(e);
            setActionResult({ ok: false, message: '更新に失敗しました' });
        } finally {
            setUpdatingId(null);
        }
    };

    const handleFullPayment = (attendee: Attendee) => {
        if (attendee.feeAmount === null) {
            setActionResult({ ok: false, message: '会費が未設定のため徴収できません' });
            return;
        }
        setConfirming({ attendee, amount: attendee.feeAmount, label: '全額徴収' });
    };

    const openPartialEditor = (attendee: Attendee) => {
        setPartialEditingId(attendee.id);
        setPartialInputs((previous) => ({
            ...previous,
            [attendee.id]: previous[attendee.id] ?? (attendee.feePaid > 0 ? attendee.feePaid.toString() : ''),
        }));
        setPartialErrors((previous) => ({ ...previous, [attendee.id]: '' }));
    };

    const confirmPartialPayment = (attendee: Attendee) => {
        const parsed = Number.parseInt((partialInputs[attendee.id] ?? '').trim(), 10);
        if (Number.isNaN(parsed)) {
            setPartialErrors((previous) => ({ ...previous, [attendee.id]: '数値を入力してください' }));
            return;
        }
        setConfirming({ attendee, amount: parsed, label: '一部徴収' });
    };

    return (
        <>
            {canEdit && (
                <QrCheckinPanel
                    groupId={groupId}
                    eventId={eventId}
                    onRequestFullPayment={handleFullPayment}
                />
            )}

            <Card as="section" aria-label="参加者の一覧">
                <div className="flex flex-col gap-4 lg:flex-row lg:items-end">
                    <Field label={canEdit ? '名前・メールアドレスで探す' : '名前で探す'} className="lg:w-72">
                        <Input
                            type="search"
                            value={searchText}
                            onChange={(event) => setSearchText(event.target.value)}
                        />
                    </Field>
                    <FilterButtons
                        label="受付"
                        options={CHECK_FILTER_OPTIONS}
                        selected={checkFilter}
                        onSelect={setCheckFilter}
                    />
                    <FilterButtons
                        label="事前回答"
                        options={RESPONSE_FILTER_OPTIONS}
                        selected={responseFilter}
                        onSelect={setResponseFilter}
                    />
                </div>
                <div role="status" className="sticky top-0 z-10">
                    {actionResult && (
                        <Alert tone={actionResult.ok ? 'success' : 'error'} className="mt-4">
                            {actionResult.message}
                        </Alert>
                    )}
                </div>

                <div className="mt-5">
                    {filteredAttendees.length === 0 ? (
                        <EmptyState title={attendees.length === 0 ? '参加者がいません' : '条件に合う参加者がいません'}>
                            {attendees.length > 0 && '検索の文字や絞り込みを変えてください。'}
                        </EmptyState>
                    ) : (
                        <Table headers={['参加者', '事前回答', '会費', '受付']}>
                            {filteredAttendees.map((attendee) => (
                                <TableRow key={attendee.id}>
                                    <TableCell>
                                        <p className="font-bold wrap-anywhere">{attendee.name}</p>
                                        {attendee.email && (
                                            <p className="text-muted-foreground wrap-anywhere">{attendee.email}</p>
                                        )}
                                    </TableCell>
                                    <TableCell label="事前回答">
                                        <AttendanceBadge status={attendee.response} />
                                        {attendee.comment && (
                                            <p className="mt-1 max-w-xs whitespace-pre-wrap wrap-anywhere">{attendee.comment}</p>
                                        )}
                                    </TableCell>
                                    <TableCell label="会費">
                                        <FeeStatus attendee={attendee} />
                                        {canEdit && isFeeUnsettled(attendee) && (
                                            <div className="mt-2 flex flex-wrap gap-2">
                                                <Button
                                                    variant="secondary"
                                                    size="xs"
                                                    onClick={() => handleFullPayment(attendee)}
                                                    disabled={payingId === attendee.id}
                                                >
                                                    {payingId === attendee.id ? '更新中…' : '全額徴収'}
                                                </Button>
                                                <Button
                                                    variant="ghost"
                                                    size="xs"
                                                    aria-expanded={partialEditingId === attendee.id}
                                                    onClick={() => openPartialEditor(attendee)}
                                                >
                                                    一部徴収
                                                </Button>
                                            </div>
                                        )}
                                        {partialEditingId === attendee.id && (
                                            <PartialPaymentForm
                                                attendee={attendee}
                                                value={partialInputs[attendee.id] ?? ''}
                                                error={partialErrors[attendee.id]}
                                                disabled={payingId === attendee.id}
                                                onChange={(value) => setPartialInputs((previous) => ({
                                                    ...previous,
                                                    [attendee.id]: value,
                                                }))}
                                                onSubmit={() => confirmPartialPayment(attendee)}
                                                onCancel={() => {
                                                    setPartialEditingId(null);
                                                    setPartialErrors((previous) => ({ ...previous, [attendee.id]: '' }));
                                                }}
                                            />
                                        )}
                                    </TableCell>
                                    <TableCell label="受付" className="md:w-56">
                                        <ReceptionStatus
                                            attendee={attendee}
                                            canEdit={canEdit}
                                            isUpdating={updatingId === attendee.id}
                                            onToggle={() => void toggleReception(attendee.id, !attendee.isRecepted)}
                                        />
                                    </TableCell>
                                </TableRow>
                            ))}
                        </Table>
                    )}
                </div>
            </Card>

            {confirming && (
                <Modal
                    title={`${confirming.label}の確認`}
                    className="max-w-md"
                    onDismiss={() => setConfirming(null)}
                    footer={(
                        <>
                            <Button variant="secondary" onClick={() => setConfirming(null)}>キャンセル</Button>
                            <Button
                                onClick={() => void submitPayment(confirming.attendee, confirming.amount, { success: `${confirming.attendee.name} さんの会費を記録しました` })}
                                disabled={payingId === confirming.attendee.id}
                            >
                                {confirming.amount.toLocaleString()} 円を記録
                            </Button>
                        </>
                    )}
                >
                    <p className="mt-2 text-sm">
                        {confirming.attendee.name}
                        <span className="text-muted-foreground">（{confirming.attendee.email}）</span>
                    </p>
                    <dl className="mt-4 divide-y border-y text-sm">
                        {[
                            { label: '会費', value: confirming.attendee.feeAmount },
                            { label: 'これまでの徴収済み', value: confirming.attendee.feePaid },
                            { label: '記録後の徴収済み', value: confirming.amount },
                        ].map(({ label, value }) => (
                            <div key={label} className="flex justify-between py-2 last:font-bold">
                                <dt>{label}</dt>
                                <dd>{value === null ? '未設定' : `${value.toLocaleString()} 円`}</dd>
                            </div>
                        ))}
                    </dl>
                    {partialErrors[confirming.attendee.id] && (
                        <Message tone="error" className="mt-3">{partialErrors[confirming.attendee.id]}</Message>
                    )}
                </Modal>
            )}
        </>
    );
}

/** 会費が設定されていて、徴収済みの金額と異なるか */
function isFeeUnsettled({ feeAmount, feePaid }: Attendee): boolean {
    return feeAmount !== null && feePaid !== feeAmount;
}

function FeeStatus({ attendee: { feeAmount, feePaid } }: { attendee: Attendee }) {
    if (feeAmount === null) return <p className="text-muted-foreground">未設定</p>;
    if (feePaid >= feeAmount) return <p>{feeAmount.toLocaleString()} 円 <Badge tone="green">徴収済み</Badge></p>;
    return (
        <p>
            {feeAmount.toLocaleString()} 円{' '}
            <Badge tone="amber">{feePaid > 0 ? `残り ${(feeAmount - feePaid).toLocaleString()} 円` : '未徴収'}</Badge>
        </p>
    );
}

function ReceptionStatus({ attendee, canEdit, isUpdating, onToggle }: {
    attendee: Attendee;
    canEdit: boolean;
    isUpdating: boolean;
    onToggle: () => void;
}) {
    if (!attendee.isRecepted && !canEdit) return <p className="text-muted-foreground">未受付</p>;
    if (!attendee.isRecepted) {
        return (
            <Button size="sm" aria-label={`${attendee.name} さんを受付する`} onClick={onToggle} disabled={isUpdating}>
                {isUpdating ? '更新中…' : '受付する'}
            </Button>
        );
    }
    return (
        <div className="flex flex-wrap items-center gap-x-2 md:-my-1.5">
            <Badge tone="green">受付済み</Badge>
            {canEdit && (
                <Button
                    variant="ghost"
                    size="xs"
                    aria-label={`${attendee.name} さんの受付を取り消す`}
                    onClick={onToggle}
                    disabled={isUpdating}
                >
                    {isUpdating ? '更新中…' : '取り消す'}
                </Button>
            )}
            {attendee.receptionUpdatedAt && (
                <p className="w-full text-xs text-muted-foreground">
                    {formatDateTime(attendee.receptionUpdatedAt, '-', { year: undefined })}
                </p>
            )}
        </div>
    );
}

/** 徴収した金額を入力するフォーム */
function PartialPaymentForm({ attendee, value, error, disabled, onChange, onSubmit, onCancel }: {
    attendee: Attendee;
    value: string;
    error?: string;
    disabled: boolean;
    onChange: (value: string) => void;
    onSubmit: () => void;
    onCancel: () => void;
}) {
    return (
        <form
            className="mt-3 max-w-xs rounded-md bg-muted p-3"
            onSubmit={(event) => {
                event.preventDefault();
                onSubmit();
            }}
        >
            <Field label="徴収済みの合計（円）" hint={attendee.feeAmount !== null && `最大 ${attendee.feeAmount.toLocaleString()} 円`}>
                <Input
                    type="number"
                    min={0}
                    max={attendee.feeAmount ?? undefined}
                    value={value}
                    onChange={(event) => onChange(event.target.value)}
                    autoFocus
                />
            </Field>
            {error && <Message tone="error" className="mt-2">{error}</Message>}
            <div className="mt-3 flex gap-2">
                <Button type="submit" size="xs" disabled={disabled}>確認へ</Button>
                <Button variant="ghost" size="xs" onClick={onCancel}>キャンセル</Button>
            </div>
        </form>
    );
}

/** 一覧の絞り込み条件を1つ選択するボタン群 */
function FilterButtons<T extends string>({ label, options, selected, onSelect }: {
    label: string;
    options: ReadonlyArray<{ value: T; label: string }>;
    selected: T;
    onSelect: (value: T) => void;
}) {
    return (
        <div role="group" aria-label={label}>
            <p className="mb-1.5 text-sm font-bold">{label}</p>
            <div className="flex flex-wrap gap-1">
                {options.map((option) => (
                    <button
                        key={option.value}
                        type="button"
                        onClick={() => onSelect(option.value)}
                        aria-pressed={option.value === selected}
                        className={[
                            'min-h-11 rounded-md px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring',
                            'hover:bg-muted aria-pressed:bg-accent aria-pressed:font-bold aria-pressed:text-accent-foreground',
                        ].join(' ')}
                    >
                        {option.label}
                    </button>
                ))}
            </div>
        </div>
    );
}
