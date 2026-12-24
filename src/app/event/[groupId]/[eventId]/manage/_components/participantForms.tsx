// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useState } from 'react';

import { addMember, importMembers } from '../actions';
import type { ImportSummary } from '../actions';
import { sendInvitation } from '../invitation/actions';
import CsvDetailColumns, { readCsvDetailColumns } from './csvDetailColumns';
import type { DetailColumnDraft } from './csvDetailColumns';
import DetailFields, { EMPTY_DETAILS_DRAFT, toDetails } from './detailFields';
import { Button } from '@/components/ui/button';
import { Checkbox, Field, Input } from '@/components/ui/form';
import { Alert, Message } from '@/components/ui/message';
import { parseCsv, resolveColumnIndex } from '@/utils/csv';

import type { SaveState } from '@/utils/uiState';
import type { FormEvent } from 'react';

type Properties = {
    groupId: string;
    eventId: string;
    /** 招待メールを送信済みか（送信済みの場合は、追加した参加者にも自動で送信する） */
    mailSent: boolean;
    /** イベントの参加者の追加情報に使われている項目名 */
    detailLabels: readonly string[];
};

/** 参加者を1名ずつ追加するフォーム */
export function AddParticipantForm({ groupId, eventId, mailSent, detailLabels }: Properties) {
    const [email, setEmail] = useState('');
    const [name, setName] = useState('');
    const [details, setDetails] = useState(EMPTY_DETAILS_DRAFT);
    const [state, setState] = useState<SaveState>('idle');
    const [message, setMessage] = useState('');

    const handleSubmit = async (event: FormEvent) => {
        event.preventDefault();
        if (!email.trim()) return;
        setState('saving');
        setMessage('');
        try {
            const result = await addMember(
                groupId,
                eventId,
                email.trim(),
                name.trim() || undefined,
                toDetails(detailLabels, details),
            );
            if (!result.ok) {
                setState('error');
                setMessage(result.message);
                return;
            }
            if (mailSent) await sendInvitation(groupId, eventId, result.data);
            setState('saved');
            setMessage(`${name.trim() || email.trim()} さんを追加しました`);
            setEmail('');
            setName('');
            setDetails(EMPTY_DETAILS_DRAFT);
        } catch (e) {
            console.error(e);
            setState('error');
            setMessage('追加に失敗しました');
        }
    };

    return (
        <form onSubmit={handleSubmit}>
            <div className="grid gap-4 sm:grid-cols-2">
                <Field label="メールアドレス" required>
                    <Input
                        type="email"
                        required
                        value={email}
                        onChange={(event) => setEmail(event.target.value)}
                        placeholder="user@example.com"
                    />
                </Field>
                <Field label="名前（任意）">
                    <Input type="text" value={name} onChange={(event) => setName(event.target.value)} placeholder="例: 山田 太郎" />
                </Field>
            </div>
            <div className="mt-4">
                <DetailFields labels={detailLabels} draft={details} onChange={setDetails} />
            </div>
            <Button type="submit" className="mt-4" disabled={state === 'saving' || !email.trim()}>
                {state === 'saving' ? '追加中…' : '追加する'}
            </Button>
            {mailSent && (
                <Message tone="muted" className="mt-3">追加すると、招待メールが自動で送信されます。</Message>
            )}
            <div role="status">
                {message && <Message tone={state === 'error' ? 'error' : 'success'} className="mt-3">{message}</Message>}
            </div>
        </form>
    );
}

/** CSVファイルから参加者をまとめて追加するフォーム */
export function ImportParticipantsForm({ groupId, eventId, mailSent }: Properties) {
    const [file, setFile] = useState<File | null>(null);
    /** 読み取ったCSVの行（読み取れない場合は空） */
    const [rows, setRows] = useState<string[][]>([]);
    const [detailColumns, setDetailColumns] = useState<readonly DetailColumnDraft[]>([]);
    const [hasHeader, setHasHeader] = useState(true);
    const [nameColumn, setNameColumn] = useState('1');
    const [emailColumn, setEmailColumn] = useState('2');
    const [state, setState] = useState<SaveState>('idle');
    const [error, setError] = useState('');
    const [summary, setSummary] = useState<ImportSummary | null>(null);
    // ファイルの選択欄は値を書き換えられないため、取り込み後に作り直して空にする
    const [inputKey, setInputKey] = useState(0);

    const header = hasHeader ? rows[0] : undefined;
    const reservedIndexes = new Set([resolveColumnIndex(nameColumn, header), resolveColumnIndex(emailColumn, header)]);
    const selectableColumns = readCsvDetailColumns(rows, hasHeader).filter(({ index }) => !reservedIndexes.has(index));

    const handleFileChange = async (selected: File | null) => {
        setFile(selected);
        setRows([]);
        setDetailColumns([]);
        if (!selected) return;
        try {
            setRows(parseCsv(await selected.text()));
        } catch (e) {
            // 形式の誤りは、取り込み時にサーバーから伝える
            console.error(e);
        }
    };

    const handleSubmit = async (event: FormEvent) => {
        event.preventDefault();
        if (!file) return;
        setState('saving');
        setError('');
        setSummary(null);
        try {
            const form = new FormData();
            form.set('file', file);
            form.set('hasHeader', hasHeader ? 'true' : 'false');
            form.set('nameColumn', nameColumn.trim());
            form.set('emailColumn', emailColumn.trim());
            form.set('detailColumns', JSON.stringify(
                detailColumns.filter(({ index }) => selectableColumns.some((column) => column.index === index)),
            ));
            const result = await importMembers(groupId, eventId, form);
            if (!result.ok) {
                setState('error');
                setError(result.message);
                return;
            }
            setState('saved');
            setSummary(result.data);
            void handleFileChange(null);
            setInputKey((previous) => previous + 1);
        } catch (e) {
            console.error(e);
            setState('error');
            setError('インポートに失敗しました');
        }
    };

    return (
        <form onSubmit={handleSubmit}>
            <div className="grid gap-4 md:grid-cols-[2fr_1fr_1fr_auto] md:items-end">
                <Field label="CSVファイル">
                    <input
                        key={inputKey}
                        type="file"
                        accept=".csv,text/csv"
                        onChange={(event) => void handleFileChange(event.target.files?.[0] ?? null)}
                        className="block min-h-11 w-full text-sm file:mr-3 file:min-h-11 file:rounded-md file:border file:border-solid file:border-input file:bg-card file:px-4 file:font-bold hover:file:bg-muted"
                    />
                </Field>
                <Field label="名前の列">
                    <Input type="text" value={nameColumn} onChange={(event) => setNameColumn(event.target.value)} placeholder="例: 1" />
                </Field>
                <Field label="メールの列">
                    <Input type="text" value={emailColumn} onChange={(event) => setEmailColumn(event.target.value)} placeholder="例: 2" />
                </Field>
                <Button type="submit" disabled={state === 'saving' || !file || !emailColumn.trim()}>
                    {state === 'saving' ? '取り込み中…' : '取り込む'}
                </Button>
            </div>
            <div className="mt-3 space-y-1">
                <Checkbox
                    checked={hasHeader}
                    onChange={(event) => {
                        setHasHeader(event.target.checked);
                        // 項目名の初期値が見出しの有無によって変わるため、選び直す
                        setDetailColumns([]);
                    }}
                >
                    1行目は見出し
                </Checkbox>
                <Message tone="muted">
                    列は左から1、2…と番号で指定します。1行目が見出しの場合は、列名でも指定できます。
                    {mailSent && '追加した参加者には、招待メールが自動で送信されます。'}
                </Message>
            </div>
            {selectableColumns.length > 0 && (
                <CsvDetailColumns columns={selectableColumns} selected={detailColumns} onChange={setDetailColumns} />
            )}
            <div role="status">
                {error && <Message tone="error" className="mt-3">{error}</Message>}
                {summary && <ImportResult summary={summary} />}
            </div>
        </form>
    );
}

function ImportResult({ summary }: { summary: ImportSummary }) {
    const skipped = summary.skipped.empty + summary.skipped.invalidEmail + summary.skipped.duplicate;
    return (
        <Alert tone={summary.mailFailed > 0 ? 'warn' : 'success'} className="mt-4">
            <p className="font-bold">
                {summary.processed} 件を取り込みました（{summary.dataRows} 行中、有効 {summary.validRows} 行）
            </p>
            <p>
                新規ユーザー {summary.createdUsers} 件、新規の出欠 {summary.createdAttendances} 件、
                {summary.updatedDetails > 0 && `登録済みの参加者への情報の追加 ${summary.updatedDetails} 件、`}
                スキップ {skipped} 件、招待メールの送信 {summary.mailed} 件
            </p>
            {summary.mailFailed > 0 && (
                <p>
                    招待メールの送信に {summary.mailFailed} 件失敗しました。「招待メール」から再送してください。
                    {summary.mailUndeliverable > 0 && `（うち ${summary.mailUndeliverable} 件は宛先不明などによる不達）`}
                </p>
            )}
        </Alert>
    );
}
