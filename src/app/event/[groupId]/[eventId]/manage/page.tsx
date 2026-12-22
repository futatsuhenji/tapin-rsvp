// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useEffect, useMemo, useState } from 'react';
import { useParams } from 'next/navigation';

import {
    addMember,
    applyStandardFee,
    getFeeData,
    getManageData,
    importMembers,
    removeMember,
} from './actions';
import type { FeeData, ImportSummary, ManageData } from './actions';
import AttendanceHistoryButton from './_components/attendanceHistoryButton';
import { EventPhaseNavigator, PhaseGuide } from './_components/eventPhaseView';
import { sendInvitation } from './invitation/actions';
import { PageContainer, PageHeader, PageMessage } from '@/components/page';
import { AttendanceBadge, Badge } from '@/components/ui/badge';
import { Button, ButtonLink, buttonVariants } from '@/components/ui/button';
import { Card, CardHeader, StatCard } from '@/components/ui/card';
import { Checkbox, Field, Input } from '@/components/ui/form';
import { Alert, Message } from '@/components/ui/message';
import { Table } from '@/components/ui/table';
import { cn } from '@/lib/utils';
import { formatDateTime } from '@/utils/dateTime';
import { getEventPhase } from '@/utils/eventPhase';

import type { EventPhase } from '@/utils/eventPhase';
import type { FetchState, SaveState } from '@/utils/uiState';

/** ヘッダーに表示する操作（関係するフェーズでのみ表示する） */
type HeaderLink = {
    path: string;
    label: string;
    phases: ReadonlyArray<EventPhase>;
    primary?: boolean;
};

const HEADER_LINKS: ReadonlyArray<HeaderLink> = [
    {
        path: '',
        label: 'イベントページへ',
        phases: ['beforeInvitation', 'accepting', 'closed', 'upcoming', 'ongoing', 'finished'],
    },
    {
        path: '/manage/administrators',
        label: '管理者の追加・管理',
        phases: ['beforeInvitation', 'accepting', 'closed', 'upcoming', 'ongoing', 'finished'],
    },
    { path: '/manage/event', label: 'イベント情報編集', phases: ['beforeInvitation', 'accepting', 'closed', 'upcoming'] },
    { path: '/manage/mailsend', label: '追加メール送信', phases: ['accepting', 'closed', 'upcoming', 'ongoing', 'finished'] },
    { path: '/manage/reminder', label: 'リマインド送信', phases: ['accepting'] },
    { path: '/manage/receptions', label: '当日出欠管理', phases: ['upcoming', 'ongoing', 'finished'] },
    { path: '/manage/invitation', label: '招待メール設定へ', phases: ['beforeInvitation', 'accepting'], primary: true },
];

function formatPercent(value: number): string {
    if (!Number.isFinite(value)) return '0%';
    const normalized = Math.min(Math.max(value, 0), 1);
    return `${(normalized * 100).toFixed(1)}%`;
}

// eslint-disable-next-line sonarjs/cognitive-complexity
export default function EventManagePage() {
    const { groupId, eventId } = useParams<{ groupId: string; eventId: string }>();

    const [fetchState, setFetchState] = useState<FetchState>('loading');
    const [data, setData] = useState<ManageData | null>(null);
    const [showActionsMobile, setShowActionsMobile] = useState(false);
    const [addEmail, setAddEmail] = useState('');
    const [addName, setAddName] = useState('');
    const [addState, setAddState] = useState<SaveState>('idle');
    const [addError, setAddError] = useState('');

    const [importFile, setImportFile] = useState<File | null>(null);
    const [importHasHeader, setImportHasHeader] = useState(true);
    const [importNameColumn, setImportNameColumn] = useState('1');
    const [importEmailColumn, setImportEmailColumn] = useState('2');
    const [importState, setImportState] = useState<SaveState>('idle');
    const [importError, setImportError] = useState('');
    const [importResult, setImportResult] = useState<ImportSummary | null>(null);

    const [feeData, setFeeData] = useState<FeeData | null>(null);
    const [feeInput, setFeeInput] = useState('');
    const [feeState, setFeeState] = useState<SaveState>('idle');
    const [feeError, setFeeError] = useState('');

    const registrationClosed = useMemo(() => {
        if (!data?.event.registrationEndsAt) return false;
        return new Date(data.event.registrationEndsAt) < new Date();
    }, [data]);

    // 表示するフェーズ（未選択の場合はイベントの状態から判定した現在のフェーズ）
    const [selectedPhase, setSelectedPhase] = useState<EventPhase | null>(null);
    const currentPhase = useMemo<EventPhase>(() => (data
        ? getEventPhase({
            mailSent: data.invitation.mailSent,
            registrationEndsAt: data.event.registrationEndsAt,
            startsAt: data.event.startsAt,
            endsAt: data.event.endsAt,
        })
        : 'beforeInvitation'), [data]);
    const phase = selectedPhase ?? currentPhase;
    const canEditParticipants = phase !== 'ongoing' && phase !== 'finished';

    const reload = async (silent = false) => {
        if (!silent) setFetchState('loading');
        try {
            setData(await getManageData(groupId, eventId));
            setFetchState('idle');
            void loadFees();
        } catch (e) {
            console.error(e);
            setFetchState('error');
        }
    };

    const loadFees = async () => {
        if (!groupId || !eventId) return;
        setFeeError('');
        try {
            const body = await getFeeData(groupId, eventId);
            setFeeData(body);
            setFeeInput(body.standardAmount !== null ? body.standardAmount.toString() : '');
        } catch (e) {
            console.error(e);
            setFeeError('会費情報の取得に失敗しました');
        }
    };

    const handleAddParticipant = async () => {
        if (!groupId || !eventId || !addEmail.trim()) return;
        setAddState('saving');
        setAddError('');
        try {
            const result = await addMember(groupId, eventId, addEmail.trim(), addName.trim() || undefined);

            if (!result.ok) {
                setAddError(result.message);
                setAddState('error');
                return;
            }
            if (data?.invitation.mailSent) {
                await sendInvitation(groupId, eventId, result.data);
            }

            setAddState('saved');
            setAddEmail('');
            setAddName('');
            await reload(true);
        } catch (e) {
            console.error(e);
            setAddError('追加に失敗しました');
            setAddState('error');
        } finally {
            setTimeout(() => setAddState('idle'), 1200);
        }
    };

    const handleImportCsv = async () => {
        if (!groupId || !eventId || !importFile) return;
        setImportState('saving');
        setImportError('');
        setImportResult(null);
        try {
            const form = new FormData();
            form.set('file', importFile);
            form.set('hasHeader', importHasHeader ? 'true' : 'false');
            form.set('nameColumn', importNameColumn.trim());
            form.set('emailColumn', importEmailColumn.trim());

            const result = await importMembers(groupId, eventId, form);

            if (!result.ok) {
                setImportError(result.message);
                setImportState('error');
                return;
            }

            setImportResult(result.data);
            setImportState('saved');
            setImportFile(null);
            await reload(true);
        } catch (e) {
            console.error(e);
            setImportError('インポートに失敗しました');
            setImportState('error');
        } finally {
            setTimeout(() => setImportState('idle'), 1400);
        }
    };

    useEffect(() => {
        void reload();
    }, [groupId, eventId]);

    const handleSaveFee = async () => {
        if (!groupId || !eventId) return;
        const parsed = Number.parseInt(feeInput, 10);
        if (Number.isNaN(parsed) || parsed < 0) {
            setFeeError('0以上の数値を入力してください');
            return;
        }

        setFeeState('saving');
        setFeeError('');
        try {
            const result = await applyStandardFee(groupId, eventId, parsed);

            if (!result.ok) {
                setFeeState('error');
                setFeeError(result.message);
                return;
            }

            setFeeData(result.data);
            setFeeInput(result.data.standardAmount !== null ? result.data.standardAmount.toString() : '');
            setFeeState('saved');
        } catch (e) {
            console.error(e);
            setFeeState('error');
            setFeeError('会費設定の保存に失敗しました');
        } finally {
            setTimeout(() => setFeeState('idle'), 1200);
        }
    };

    if (fetchState === 'loading' || !data) {
        return <PageMessage>ローディング中…</PageMessage>;
    }

    if (fetchState === 'error') {
        return <PageMessage>データ取得に失敗しました。</PageMessage>;
    }

    return (
        <PageContainer width="6xl">
            <div className="mb-6 flex flex-col gap-4">
                <PageHeader
                    label="管理ダッシュボード"
                    title={data.event.name}
                    description={data.event.description && (
                        <p className="text-base text-gray-700 whitespace-pre-wrap">{data.event.description}</p>
                    )}
                />

                <div className="flex items-center justify-between gap-3 md:hidden">
                    <span className="text-sm text-gray-600">操作</span>
                    <Button variant="secondary" size="sm" onClick={() => setShowActionsMobile((v) => !v)}>
                        {showActionsMobile ? '閉じる' : '表示する'}
                    </Button>
                </div>

                <div
                    className={`flex w-full flex-col items-stretch gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-end sm:gap-2 ${showActionsMobile ? 'flex' : 'hidden'} md:flex`}
                >
                    <Button variant="secondary" size="sm" onClick={() => void reload()}>再読み込み</Button>
                    {HEADER_LINKS.filter((link) => link.phases.includes(phase)).map((link) => (
                        <ButtonLink
                            key={link.path}
                            href={`/event/${groupId}/${eventId}${link.path}`}
                            variant={link.primary ? 'primary' : 'secondary'}
                            size="sm"
                        >
                            {link.label}
                        </ButtonLink>
                    ))}
                </div>
            </div>

            <div className="mb-6 space-y-4">
                <EventPhaseNavigator current={currentPhase} selected={phase} onSelect={setSelectedPhase} />
                <PhaseGuide phase={phase} groupId={groupId} eventId={eventId} />
            </div>

            <section className="grid gap-4 md:grid-cols-4 mb-6">
                <StatCard label="回答期限" value={formatDateTime(data.event.registrationEndsAt)} valueClassName="text-lg">
                    <Message tone={registrationClosed ? 'error' : 'success'}>
                        {registrationClosed ? '締切を過ぎています' : '回答受付中'}
                    </Message>
                </StatCard>
                <StatCard
                    label="招待メール"
                    value={data.invitation.hasMail ? '作成済み' : '未作成'}
                    valueClassName="text-lg"
                >
                    {data.invitation.hasMail && `最終送信: ${formatDateTime(data.invitation.sentAt, '未送信')}`}
                </StatCard>
                <StatCard label="メール開封率" value={formatPercent(data.mailOpen.rate)}>
                    {data.invitation.mailSent
                        ? `開封 ${data.mailOpen.opened} / ${data.mailOpen.total} 名`
                        : '送信前または未送信'}
                </StatCard>
                <StatCard label="会場" value={data.event.place || '未設定'} valueClassName="text-lg">
                    {data.event.mapUrl && (
                        <a className="text-blue-600 hover:underline" href={data.event.mapUrl} target="_blank" rel="noreferrer">地図を開く</a>
                    )}
                </StatCard>
            </section>

            <section className="grid gap-4 md:grid-cols-2 mb-6">
                <Card className="p-5">
                    <CardHeader title="スケジュール" />
                    <dl className="mt-3 space-y-2 text-gray-800">
                        <div>
                            <dt className="text-sm text-gray-500">開始</dt>
                            <dd className="text-base">{formatDateTime(data.event.startsAt)}</dd>
                        </div>
                        <div>
                            <dt className="text-sm text-gray-500">終了</dt>
                            <dd className="text-base">{formatDateTime(data.event.endsAt)}</dd>
                        </div>
                    </dl>
                </Card>
                <Card className="p-5">
                    <CardHeader title="出欠サマリ">
                        <span className="text-sm text-gray-500">合計 {data.attendance.total} 名</span>
                    </CardHeader>
                    <div className="mt-4 space-y-2">
                        <SummaryRow label="出席" value={data.attendance.presence} total={data.attendance.total} color="bg-green-500" />
                        <SummaryRow label="遅刻・早退" value={data.attendance.partial} total={data.attendance.total} color="bg-amber-500" />
                        <SummaryRow label="欠席" value={data.attendance.absence} total={data.attendance.total} color="bg-red-500" />
                        <SummaryRow
                            label="未回答"
                            value={data.attendance.unanswered}
                            total={data.attendance.total}
                            color="bg-gray-400"
                            segments={[
                                { label: '未開封', value: data.attendance.unanswered - data.attendance.opened, color: 'bg-gray-400' },
                                { label: '開封済', value: data.attendance.opened, color: 'bg-sky-500' },
                            ]}
                        />
                    </div>
                </Card>
            </section>

            <Card as="section" id="fees" className={cn('mb-6 p-5', phase === 'beforeInvitation' && 'hidden')}>
                <CardHeader title="会費設定" description="標準会費を設定すると全参加者の会費レコードに適用されます。">
                    <Button variant="secondary" size="sm" onClick={() => void loadFees()}>再読み込み</Button>
                </CardHeader>

                <div className="mt-4 grid gap-3 md:grid-cols-[1fr_auto] md:items-end">
                    <Field label="標準会費 (円)">
                        <Input
                            type="number"
                            min={0}
                            value={feeInput}
                            onChange={(event) => setFeeInput(event.target.value)}
                            placeholder="例: 2000"
                        />
                    </Field>
                    <Button variant="accent" onClick={handleSaveFee} disabled={feeState === 'saving'}>
                        {feeState === 'saving' ? '適用中…' : '全員に適用'}
                    </Button>
                </div>

                {feeError && <Message tone="error" className="mt-2">{feeError}</Message>}
                {feeState === 'saved' && !feeError && (
                    <Message tone="success" className="mt-2">会費設定を更新しました</Message>
                )}

                <div className="mt-4 grid gap-3 sm:grid-cols-3">
                    <StatCard
                        label="合計徴収予定"
                        value={feeData ? `${feeData.summary.totalDue.toLocaleString()} 円` : '-'}
                        valueClassName="text-xl"
                    />
                    <StatCard
                        label="徴収済み"
                        value={feeData ? `${feeData.summary.totalPaid.toLocaleString()} 円` : '-'}
                        valueClassName="text-xl"
                    />
                    <StatCard
                        label="未収"
                        value={feeData ? `${feeData.summary.remaining.toLocaleString()} 円` : '-'}
                        valueClassName="text-xl"
                        tone="warn"
                    />
                </div>
            </Card>

            <Card as="section" id="participants" className="p-5">
                <CardHeader title="参加者リスト">
                    <div className="flex flex-wrap items-center gap-3">
                        <Message tone="muted">最新の出欠状況を表示しています</Message>
                        <a
                            href={`/api/events/${groupId}/${eventId}/manage/members/export`}
                            download
                            className={buttonVariants({ variant: 'secondary', size: 'sm' })}
                        >
                            CSVエクスポート
                        </a>
                    </div>
                </CardHeader>
                <div
                    className={[
                        'mt-4 rounded-md border border-dashed border-gray-200 bg-gray-50 p-4',
                        canEditParticipants ? '' : 'hidden',
                    ].join(' ')}
                >
                    <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
                        <div>
                            <h3 className="text-base font-semibold text-gray-900">CSVで一括追加</h3>
                            <p className="text-sm text-gray-600">1行目をヘッダーとして扱うかを選び、列を指定してアップロードします。</p>
                        </div>
                        <Checkbox
                            checked={importHasHeader}
                            onChange={(event) => setImportHasHeader(event.target.checked)}
                        >
                            1行目はヘッダー
                        </Checkbox>
                    </div>

                    <div className="mt-3 grid gap-3 md:grid-cols-[2fr_1fr_1fr_auto] md:items-end">
                        <Field label="CSVファイル">
                            <input
                                type="file"
                                accept=".csv,text/csv"
                                onChange={(event) => setImportFile(event.target.files?.[0] ?? null)}
                                className="block w-full cursor-pointer text-sm text-gray-800 file:mr-3 file:rounded-md file:border-0 file:bg-blue-600 file:px-4 file:py-2 file:font-medium file:text-white hover:file:bg-blue-700"
                            />
                        </Field>
                        <Field label="名前列">
                            <Input
                                type="text"
                                value={importNameColumn}
                                onChange={(event) => setImportNameColumn(event.target.value)}
                                placeholder="例: 1 または name"
                            />
                        </Field>
                        <Field label="メール列">
                            <Input
                                type="text"
                                value={importEmailColumn}
                                onChange={(event) => setImportEmailColumn(event.target.value)}
                                placeholder="例: 2 または email"
                            />
                        </Field>
                        <Button
                            variant="success"
                            onClick={handleImportCsv}
                            disabled={importState === 'saving' || !importFile || !importEmailColumn.trim()}
                        >
                            {importState === 'saving' ? '取り込み中…' : 'CSVをインポート'}
                        </Button>
                    </div>
                    <p className="mt-2 text-xs text-gray-500">列番号は1始まり。ヘッダーがある場合は列名でも指定できます。</p>
                    {importError && <Message tone="error" className="mt-2">{importError}</Message>}
                    {importResult && !importError && (
                        <div className="mt-2 space-y-1 text-sm text-gray-700">
                            <p>処理: {importResult.processed} 件 (有効 {importResult.validRows} / {importResult.dataRows} 行)</p>
                            <p className="text-gray-600">
                                新規ユーザー {importResult.createdUsers} ・新規出欠 {importResult.createdAttendances} ・スキップ {importResult.skipped.empty + importResult.skipped.invalidEmail + importResult.skipped.duplicate} ・メール送信 {importResult.mailed}
                                {importResult.mailSent ? ' (既存テンプレートを自動送信)' : ''}
                            </p>
                            {importResult.mailFailed > 0 && (
                                <p className="text-red-600">
                                    招待メールの送信に {importResult.mailFailed} 件失敗しました。招待メール設定から再送してください。
                                    {importResult.mailUndeliverable > 0
                                        && `（うち ${importResult.mailUndeliverable} 件は宛先不明などによる不達）`}
                                </p>
                            )}
                        </div>
                    )}
                </div>

                <div
                    className={[
                        'mt-4 grid gap-3 sm:grid-cols-[2fr_2fr_auto] sm:items-end',
                        canEditParticipants ? '' : 'hidden',
                    ].join(' ')}
                >
                    <Field label="メールアドレス">
                        <Input
                            type="email"
                            value={addEmail}
                            onChange={(event) => setAddEmail(event.target.value)}
                            placeholder="user@example.com"
                        />
                    </Field>
                    <Field label="名前 (任意)">
                        <Input
                            type="text"
                            value={addName}
                            onChange={(event) => setAddName(event.target.value)}
                            placeholder="表示名を入力"
                        />
                    </Field>
                    <Button onClick={handleAddParticipant} disabled={addState === 'saving' || !addEmail.trim()}>
                        {addState === 'saving' ? '追加中…' : '参加者を追加'}
                    </Button>
                    {addError && <Message tone="error" className="sm:col-span-3">{addError}</Message>}
                    {addState === 'saved' && !addError && (
                        <Message tone="success" className="sm:col-span-3">参加者を追加しました</Message>
                    )}
                </div>
                {data.delivery.undeliverable > 0 && (
                    <Alert tone="error" className="mt-4">
                        メールが届かなかった参加者が {data.delivery.undeliverable} 名います（「不達」の表示）。
                        メールアドレスに誤りがないか確認し、必要に応じて正しいアドレスで参加者を追加し直してください。
                    </Alert>
                )}
                <Table
                    headers={['名前', 'メール', 'ステータス', 'コメント', '更新', '操作']}
                    className="mt-4"
                    tableClassName="min-w-[820px] md:min-w-full"
                >
                    {data.attendees.map((attendee) => (
                        <tr key={attendee.id} className="hover:bg-gray-50">
                            <td className="px-4 py-2 font-medium text-gray-900">{attendee.name}</td>
                            <td className="px-4 py-2 text-gray-700">{attendee.email}</td>
                            <td className="px-4 py-2">
                                <AttendanceBadge status={attendee.status} opened={attendee.isMailOpened} />
                                {attendee.deliveryFailedAt && (
                                    <Badge
                                        tone="alert"
                                        title={attendee.deliveryError ?? undefined}
                                        className="ml-2"
                                    >
                                        不達
                                    </Badge>
                                )}
                            </td>
                            <td className="px-4 py-2 text-gray-700">{attendee.comment ?? '—'}</td>
                            <td className="px-4 py-2 text-gray-600">{formatDateTime(attendee.updatedAt)}</td>
                            <td className="px-4 py-2">
                                <div className="flex flex-wrap gap-2">
                                    <AttendanceHistoryButton
                                        groupId={groupId}
                                        eventId={eventId}
                                        userId={attendee.id}
                                        userName={attendee.name}
                                    />
                                    <Button
                                        variant="danger"
                                        size="xs"
                                        onClick={async () => {
                                            if (!groupId || !eventId) return;
                                            const confirmed = globalThis.confirm('この参加者を削除しますか？');
                                            if (!confirmed) return;
                                            const result = await removeMember(groupId, eventId, attendee.id);
                                            if (!result.ok) {
                                                alert(result.message);
                                                return;
                                            }
                                            await reload(true);
                                        }}
                                    >
                                        削除
                                    </Button>
                                </div>
                            </td>
                        </tr>
                    ))}
                </Table>
            </Card>
        </PageContainer>
    );
}

function SummaryRow({
    label,
    value,
    total,
    color,
    segments,
}: {
    label: string;
    value: number;
    total: number;
    color: string;
    segments?: { label: string; value: number; color: string }[];
}) {
    const toRatio = (v: number) => (total > 0 ? (v / total) * 100 : 0);
    const bars = segments ?? [{ label, value, color }];
    return (
        <div>
            <div className="flex items-center justify-between text-sm text-gray-700">
                <span>
                    {label}
                    {segments && (
                        <span className="ml-2 text-xs text-gray-500">
                            {segments.map((segment) => `${segment.label} ${segment.value}`).join(' / ')}
                        </span>
                    )}
                </span>
                <span className="font-semibold">{value} 名</span>
            </div>
            <div className="mt-1 flex h-2 overflow-hidden rounded-full bg-gray-100">
                {bars.map((bar) => (
                    <div key={bar.label} className={`h-full ${bar.color}`} style={{ width: `${toRatio(bar.value)}%` }} />
                ))}
            </div>
        </div>
    );
}
