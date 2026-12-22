// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useEffect, useMemo, useState } from 'react';
import { useParams } from 'next/navigation';

import { getReceptionData, updateReception } from './actions';
import type { Attendee, AttendanceStatus, ReceptionData } from './actions';
import QrCheckinPanel from './_components/qrCheckinPanel';
import { PageContainer, PageHeader, PageMessage } from '@/components/page';
import { AttendanceBadge, Badge } from '@/components/ui/badge';
import { Button, ButtonLink } from '@/components/ui/button';
import { Card, StatCard } from '@/components/ui/card';
import { Field, Input } from '@/components/ui/form';
import { Message } from '@/components/ui/message';
import { Modal } from '@/components/ui/modal';
import { Table } from '@/components/ui/table';
import { ATTENDANCE_LABELS } from '@/utils/attendanceLabels';
import { formatDateTime } from '@/utils/dateTime';

import type { FetchState } from '@/utils/uiState';

type CheckFilter = 'all' | 'checked' | 'pending';

type ResponseFilter = 'all' | AttendanceStatus;

const CHECK_FILTER_OPTIONS: ReadonlyArray<{ value: CheckFilter; label: string }> = [
    { value: 'all', label: 'すべて' },
    { value: 'checked', label: '受付済み' },
    { value: 'pending', label: '未受付' },
];

const RESPONSE_FILTER_OPTIONS: ReadonlyArray<{ value: ResponseFilter; label: string }> = [
    { value: 'all', label: '指定なし' },
    ...(Object.keys(ATTENDANCE_LABELS) as AttendanceStatus[])
        .map((value) => ({ value, label: ATTENDANCE_LABELS[value] })),
];

export default function ReceptionManagePage() {
    const { groupId, eventId } = useParams<{ groupId: string; eventId: string }>();

    const [data, setData] = useState<ReceptionData | null>(null);
    const [fetchState, setFetchState] = useState<FetchState>('loading');
    const [fetchError, setFetchError] = useState('');
    const [searchText, setSearchText] = useState('');
    const [checkFilter, setCheckFilter] = useState<CheckFilter>('all');
    const [responseFilter, setResponseFilter] = useState<ResponseFilter>('all');
    const [updatingId, setUpdatingId] = useState<string | null>(null);
    const [payingId, setPayingId] = useState<string | null>(null);
    const [partialEditingId, setPartialEditingId] = useState<string | null>(null);
    const [partialInputs, setPartialInputs] = useState<Record<string, string>>({});
    const [partialErrors, setPartialErrors] = useState<Record<string, string>>({});
    const [confirming, setConfirming] = useState<{ attendee: Attendee; amount: number; label: string } | null>(null);
    const [actionMessage, setActionMessage] = useState('');

    const load = async () => {
        if (!groupId || !eventId) return;
        setFetchState('loading');
        setFetchError('');
        try {
            setData(await getReceptionData(groupId, eventId));
            setFetchState('idle');
        } catch (e) {
            console.error(e);
            setFetchState('error');
            setFetchError('データの取得に失敗しました');
        }
    };

    useEffect(() => {
        void load();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [groupId, eventId]);

    const filteredAttendees = useMemo(() => {
        if (!data) return [] as Attendee[];
        const keyword = searchText.trim().toLowerCase();
        return data.attendees.filter((attendee) => {
            const matchesKeyword = keyword.length === 0
                || attendee.name.toLowerCase().includes(keyword)
                || attendee.email.toLowerCase().includes(keyword);
            const matchesCheck = checkFilter === 'all'
                || (checkFilter === 'checked' ? attendee.isRecepted : !attendee.isRecepted);
            const matchesResponse = responseFilter === 'all'
                ? true
                : attendee.response === responseFilter;
            return matchesKeyword && matchesCheck && matchesResponse;
        });
    }, [checkFilter, data, responseFilter, searchText]);

    const updateAttendee = (attendee: Attendee) => {
        setData((previous) => {
            if (!previous) return previous;
            const attendees = previous.attendees.map((item) =>
                item.id === attendee.id ? attendee : item,
            );
            const checkedIn = attendees.filter((item) => item.isRecepted).length;
            const feeTotal = attendees.reduce((sum, item) => sum + (item.feeAmount ?? 0), 0);
            const feePaid = attendees.reduce((sum, item) => sum + (item.feePaid ?? 0), 0);

            return {
                ...previous,
                attendees,
                reception: {
                    total: attendees.length,
                    checkedIn,
                    pending: attendees.length - checkedIn,
                },
                fee: {
                    totalDue: feeTotal,
                    totalPaid: feePaid,
                    remaining: Math.max(feeTotal - feePaid, 0),
                },
            };
        });
    };

    const submitPayment = async (attendee: Attendee, amount: number, message: { success: string }) => {
        if (!groupId || !eventId) return;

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
        setActionMessage('');
        setPartialErrors((previous) => ({ ...previous, [attendee.id]: '' }));
        try {
            const result = await updateReception(groupId, eventId, {
                userId: attendee.id,
                receipted: amount,
                amount: attendee.feeAmount ?? undefined,
            });

            if (!result.ok) {
                setActionMessage(result.message);
                return;
            }

            updateAttendee(result.data);
            setActionMessage(message.success);
            setPartialEditingId(null);
            setConfirming(null);
        } catch (e) {
            console.error(e);
            setActionMessage('会費の更新に失敗しました');
        } finally {
            setPayingId(null);
            setTimeout(() => setActionMessage(''), 1600);
        }
    };

    const toggleReception = async (attendeeId: string, next: boolean) => {
        if (!groupId || !eventId) return;
        setUpdatingId(attendeeId);
        setActionMessage('');
        try {
            const result = await updateReception(groupId, eventId, { userId: attendeeId, isRecepted: next });

            if (!result.ok) {
                setActionMessage(result.message);
                return;
            }

            updateAttendee(result.data);
            setActionMessage(next ? '受付済みにしました' : '受付を取り消しました');
        } catch (e) {
            console.error(e);
            setActionMessage('更新に失敗しました');
        } finally {
            setUpdatingId(null);
            setTimeout(() => setActionMessage(''), 1600);
        }
    };

    const handleFullPayment = (attendee: Attendee) => {
        if (attendee.feeAmount === null) {
            setActionMessage('会費が未設定のため徴収できません');
            return;
        }
        setConfirming({ attendee, amount: attendee.feeAmount, label: '全額徴収' });
    };

    if (fetchState === 'loading') {
        return <PageMessage>読み込み中です…</PageMessage>;
    }

    if (fetchState === 'error' || !data) {
        return <PageMessage>{fetchError || 'データを取得できませんでした'}</PageMessage>;
    }

    return (
        <>
            <PageContainer width="6xl" className="py-8">
                <PageHeader
                    className="mb-6"
                    label="当日出欠管理"
                    title={data.event.name}
                    description={(
                        <>
                            <p>会場: {data.event.place || '未設定'}</p>
                            <p>参加者がイベントページに表示する受付用QRコードを、スマートフォンのカメラで読み取ると受付できます。</p>
                        </>
                    )}
                    actions={(
                        <>
                            <ButtonLink href={`/event/${groupId}/${eventId}/register`} size="sm">
                                新規会員登録ページ
                            </ButtonLink>
                            <ButtonLink href={`/event/${groupId}/${eventId}`} size="sm">イベントページへ</ButtonLink>
                        </>
                    )}
                />

                <section className="grid gap-4 sm:grid-cols-3">
                    <StatCard label="登録済み" value={`${data.reception.total} 名`}>
                        招待済み / 参加予定
                    </StatCard>
                    <StatCard label="受付済み" value={`${data.reception.checkedIn} 名`} tone="success">
                        当日チェックイン完了
                    </StatCard>
                    <StatCard label="未受付" value={`${data.reception.pending} 名`} tone="warn">
                        まだ来場が確認できていません
                    </StatCard>
                </section>

                <section className="mt-4 grid gap-4 sm:grid-cols-3">
                    <StatCard label="会費合計" value={`${data.fee.totalDue.toLocaleString()} 円`}>
                        設定されている会費の合計
                    </StatCard>
                    <StatCard label="徴収済み" value={`${data.fee.totalPaid.toLocaleString()} 円`} tone="success">
                        受領が記録された金額
                    </StatCard>
                    <StatCard label="未収" value={`${data.fee.remaining.toLocaleString()} 円`} tone="warn">
                        残り徴収予定
                    </StatCard>
                </section>

                <QrCheckinPanel
                    groupId={groupId}
                    eventId={eventId}
                    onCheckedIn={updateAttendee}
                    onRequestFullPayment={handleFullPayment}
                />

                <Card as="section" className="mt-6 p-4">
                    <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
                        <div className="flex flex-1 flex-col gap-3 sm:flex-row">
                            <Field label="検索" className="sm:w-1/2">
                                <Input
                                    type="text"
                                    value={searchText}
                                    onChange={(event) => setSearchText(event.target.value)}
                                    placeholder="名前・メールで絞り込み"
                                />
                            </Field>
                            <FilterButtons
                                label="受付ステータス"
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
                        <Button variant="secondary" size="sm" onClick={() => void load()}>最新の状態を取得</Button>
                    </div>
                    {actionMessage && <Message className="mt-3">{actionMessage}</Message>}
                </Card>

                <Table
                    headers={['参加者', 'メール', '事前回答', '更新', '会費', '受付']}
                    className="mt-4 rounded-lg shadow-sm"
                    tableClassName="min-w-[1080px]"
                >
                    {filteredAttendees.length === 0 && (
                        <tr>
                            <td className="px-4 py-6 text-center text-gray-500" colSpan={6}>
                                対象の参加者がいません。
                            </td>
                        </tr>
                    )}
                    {filteredAttendees.map((attendee) => (
                        <tr key={attendee.id} className="hover:bg-gray-50">
                            <td className="px-4 py-3 font-medium text-gray-900">{attendee.name}</td>
                            <td className="px-4 py-3 text-gray-700">{attendee.email}</td>
                            <td className="px-4 py-3">
                                <AttendanceBadge status={attendee.response} />
                                {attendee.comment && (
                                    <p className="mt-1 text-xs text-gray-500 truncate" title={attendee.comment}>{attendee.comment}</p>
                                )}
                            </td>
                            <td className="px-4 py-3 text-gray-600">
                                <div className="text-xs">{formatDateTime(attendee.updatedAt)}</div>
                                {attendee.receptionUpdatedAt && (
                                    <div className="text-[11px] text-gray-500">受付: {formatDateTime(attendee.receptionUpdatedAt)}</div>
                                )}
                            </td>
                            <td className="px-4 py-3">
                                <div className="space-y-2">
                                    <div className="flex items-center gap-3">
                                        <div>
                                            <p className="text-sm font-semibold text-gray-900">{attendee.feeAmount !== null ? `${attendee.feeAmount.toLocaleString()} 円` : '未設定'}</p>
                                            <p className="text-xs text-gray-600">{attendee.feePaid > 0 ? `徴収済み ${attendee.feePaid.toLocaleString()} 円` : '未徴収'}</p>
                                        </div>
                                        <div className="flex flex-wrap gap-2">
                                            {(attendee.feeAmount === null || attendee.feePaid !== attendee.feeAmount) && (
                                                <>
                                                    <Button
                                                        variant="accent"
                                                        size="sm"
                                                        onClick={() => handleFullPayment(attendee)}
                                                        disabled={payingId === attendee.id || attendee.feeAmount === null}
                                                    >
                                                        {payingId === attendee.id ? '更新中…' : '全額徴収'}
                                                    </Button>
                                                    <Button
                                                        variant="secondary"
                                                        size="sm"
                                                        onClick={() => {
                                                            setPartialEditingId(attendee.id);
                                                            setPartialInputs((previous) => ({ ...previous, [attendee.id]: previous[attendee.id] ?? (attendee.feePaid > 0 ? attendee.feePaid.toString() : '') }));
                                                            setPartialErrors((previous) => ({ ...previous, [attendee.id]: '' }));
                                                        }}
                                                    >
                                                        一部徴収
                                                    </Button>
                                                </>
                                            )}
                                        </div>
                                    </div>
                                    {partialEditingId === attendee.id && (
                                        <div className="space-y-2 rounded-md border border-gray-200 bg-gray-50 p-3">
                                            <Field label="徴収額 (円)">
                                                <Input
                                                    type="number"
                                                    min={0}
                                                    max={attendee.feeAmount ?? undefined}
                                                    value={partialInputs[attendee.id] ?? ''}
                                                    onChange={(event) => setPartialInputs((previous) => ({ ...previous, [attendee.id]: event.target.value }))}
                                                    placeholder={attendee.feeAmount !== null ? `最大 ${attendee.feeAmount.toLocaleString()} 円` : '金額を入力'}
                                                />
                                            </Field>
                                            {partialErrors[attendee.id] && (
                                                <Message tone="error">{partialErrors[attendee.id]}</Message>
                                            )}
                                            <div className="flex flex-wrap gap-2">
                                                <Button
                                                    size="sm"
                                                    onClick={() => {
                                                        const parsed = Number.parseInt((partialInputs[attendee.id] ?? '').trim(), 10);
                                                        if (Number.isNaN(parsed)) {
                                                            setPartialErrors((previous) => ({ ...previous, [attendee.id]: '数値を入力してください' }));
                                                            return;
                                                        }
                                                        setConfirming({ attendee, amount: parsed, label: '一部徴収' });
                                                    }}
                                                    disabled={payingId === attendee.id}
                                                >
                                                    保存
                                                </Button>
                                                <Button
                                                    variant="secondary"
                                                    size="sm"
                                                    onClick={() => {
                                                        setPartialEditingId(null);
                                                        setPartialErrors((previous) => ({ ...previous, [attendee.id]: '' }));
                                                    }}
                                                >
                                                    キャンセル
                                                </Button>
                                            </div>
                                        </div>
                                    )}
                                </div>
                            </td>
                            <td className="px-4 py-3">
                                <div className="flex items-center gap-3">
                                    <Badge tone={attendee.isRecepted ? 'green' : 'gray'}>
                                        {attendee.isRecepted ? '受付済み' : '未受付'}
                                    </Badge>
                                    <Button
                                        variant={attendee.isRecepted ? 'secondary' : 'primary'}
                                        size="sm"
                                        onClick={() => void toggleReception(attendee.id, !attendee.isRecepted)}
                                        disabled={updatingId === attendee.id}
                                    >
                                        {updatingId === attendee.id
                                            ? '更新中…'
                                        // eslint-disable-next-line sonarjs/no-nested-conditional
                                            : (attendee.isRecepted
                                                ? '受付取消'
                                                : '受付する')}
                                    </Button>
                                </div>
                            </td>
                        </tr>
                    ))}
                </Table>
            </PageContainer>

            {confirming && (
                <Modal
                    title={`${confirming.label}の確認`}
                    className="max-w-md"
                    footer={(
                        <>
                            <Button variant="secondary" onClick={() => setConfirming(null)}>キャンセル</Button>
                            <Button
                                variant="accent"
                                onClick={() => void submitPayment(confirming.attendee, confirming.amount, { success: `${confirming.label}として保存しました` })}
                                disabled={payingId === confirming.attendee.id}
                            >
                                記録する
                            </Button>
                        </>
                    )}
                >
                    <p className="mt-2 text-sm text-gray-600">{confirming.attendee.name} ({confirming.attendee.email}) に対して {confirming.amount.toLocaleString()} 円を記録します。よろしいですか？</p>
                    <div className="mt-4 grid gap-2 text-sm text-gray-700">
                        <div className="flex justify-between"><span>設定会費</span><span>{confirming.attendee.feeAmount !== null ? `${confirming.attendee.feeAmount.toLocaleString()} 円` : '未設定'}</span></div>
                        <div className="flex justify-between"><span>現在の徴収済み</span><span>{confirming.attendee.feePaid.toLocaleString()} 円</span></div>
                        <div className="flex justify-between font-semibold"><span>今回記録する金額</span><span>{confirming.amount.toLocaleString()} 円</span></div>
                    </div>
                </Modal>
            )}
        </>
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
        <Field as="div" label={label} className="flex-1">
            <div className="flex flex-wrap gap-2">
                {options.map((option) => (
                    <Button
                        key={option.value}
                        variant="secondary"
                        size="sm"
                        onClick={() => onSelect(option.value)}
                        aria-pressed={option.value === selected}
                        className="aria-pressed:border-blue-500 aria-pressed:bg-blue-50 aria-pressed:text-blue-700"
                    >
                        {option.label}
                    </Button>
                ))}
            </div>
        </Field>
    );
}
