// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useState } from 'react';

import { addMember, importMembers } from '../actions';
import type { ImportSummary } from '../actions';
import { sendInvitation } from '../invitation/actions';
import { Button } from '@/components/ui/button';
import { Checkbox, Field, Input } from '@/components/ui/form';
import { Alert, Message } from '@/components/ui/message';

import type { SaveState } from '@/utils/uiState';
import type { FormEvent } from 'react';

type Properties = {
    groupId: string;
    eventId: string;
    /** 招待メールを送信済みか（送信済みの場合は、追加した参加者にも自動で送信する） */
    mailSent: boolean;
    /** 参加者を追加したときに呼び出される */
    onAdded: () => Promise<void>;
};

/** 参加者を1名ずつ追加するフォーム */
export function AddParticipantForm({ groupId, eventId, mailSent, onAdded }: Properties) {
    const [email, setEmail] = useState('');
    const [name, setName] = useState('');
    const [state, setState] = useState<SaveState>('idle');
    const [message, setMessage] = useState('');

    const handleSubmit = async (event: FormEvent) => {
        event.preventDefault();
        if (!email.trim()) return;
        setState('saving');
        setMessage('');
        try {
            const result = await addMember(groupId, eventId, email.trim(), name.trim() || undefined);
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
            await onAdded();
        } catch (e) {
            console.error(e);
            setState('error');
            setMessage('追加に失敗しました');
        }
    };

    return (
        <form onSubmit={handleSubmit}>
            <div className="grid gap-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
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
                <Button type="submit" disabled={state === 'saving' || !email.trim()}>
                    {state === 'saving' ? '追加中…' : '追加する'}
                </Button>
            </div>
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
export function ImportParticipantsForm({ groupId, eventId, mailSent, onAdded }: Properties) {
    const [file, setFile] = useState<File | null>(null);
    const [hasHeader, setHasHeader] = useState(true);
    const [nameColumn, setNameColumn] = useState('1');
    const [emailColumn, setEmailColumn] = useState('2');
    const [state, setState] = useState<SaveState>('idle');
    const [error, setError] = useState('');
    const [summary, setSummary] = useState<ImportSummary | null>(null);
    // ファイルの選択欄は値を書き換えられないため、取り込み後に作り直して空にする
    const [inputKey, setInputKey] = useState(0);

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
            const result = await importMembers(groupId, eventId, form);
            if (!result.ok) {
                setState('error');
                setError(result.message);
                return;
            }
            setState('saved');
            setSummary(result.data);
            setFile(null);
            setInputKey((previous) => previous + 1);
            await onAdded();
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
                        onChange={(event) => setFile(event.target.files?.[0] ?? null)}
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
                <Checkbox checked={hasHeader} onChange={(event) => setHasHeader(event.target.checked)}>
                    1行目は見出し
                </Checkbox>
                <Message tone="muted">
                    列は左から1、2…と番号で指定します。1行目が見出しの場合は、列名でも指定できます。
                    {mailSent && '追加した参加者には、招待メールが自動で送信されます。'}
                </Message>
            </div>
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
