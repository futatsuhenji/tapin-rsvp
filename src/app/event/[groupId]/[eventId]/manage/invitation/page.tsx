// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-FileCopyrightText: 2026 iise2xqyz <iise2xqyz@gmail.com>
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import RichMailEditor from '@/components/richMailEditor';

import { plainTextToDocument } from '@/hooks/useRichMailEditor';
import { htmlToPlainText } from '@/utils/mailText';
import { VISITOR_LIST_SHARING_NOTICE } from '@/utils/visitorListSharing';
import type { JSONContent } from '@tiptap/react';

import {
    createInvitation,
    getInvitation,
    getVisitorListSharing,
    getSmtpSetting,
    saveSmtpSetting,
    sendInvitation,
    updateInvitation,
} from './actions';
import type { InvitationInput, SendSummary } from './actions';

/**
 * - create: 未作成
 * - edit: 保存済み
 * - view: 送付済み
 */
type Mode = 'create' | 'edit' | 'view';

type EventMail = {
    title: string;
    body: string;
};

type SaveState = 'idle' | 'saving' | 'saved' | 'error';

/** 高度な編集（リッチエディタ）で作成した本文 */
type CustomMail = {
    json?: JSONContent | null;
    html?: string | null;
};

type SmtpSettingState = {
    enabled: boolean;
    host: string;
    port: string;
    secure: boolean;
    user: string;
    password: string;
    fromName: string;
    fromEmail: string;
    hasPassword: boolean;
};

/**
 * 送信に失敗したメールがあれば、その内容を伝える通知文を生成する。
 *
 * @param summary - 送信結果
 * @returns 通知文（失敗がなければ null）
 */
function buildSendFailureNotice(summary: SendSummary): string | null {
    const { undeliverable } = summary;
    const temporaryFailures = summary.failed - undeliverable;
    const notices: string[] = [];
    if (undeliverable > 0) {
        notices.push(`${undeliverable}件のメールが宛先不明などの理由で届きませんでした。管理ダッシュボードで対象者を確認してください。`);
    }
    if (temporaryFailures > 0) {
        notices.push(`${temporaryFailures}件のメール送信に失敗しました。時間をおいて再送してください。`);
    }
    return notices.length > 0 ? notices.join('\n') : null;
}

export default function EventInvitationPage() {

    const [mode, setMode] = useState<Mode>('create');

    const [mail, setMail] = useState<EventMail>({
        title: '',
        body: '',
    });
    const [isSaving, setIsSaving] = useState(false);
    const [isSending, setIsSending] = useState(false);
    const [isOpenEditor, setIsOpenEditor] = useState(false);
    // リッチエディタの最新の内容（エディタから随時同期される）
    const [customJson, setCustomJson] = useState<JSONContent | null>(null);
    const [customHtml, setCustomHtml] = useState('');
    // リッチエディタの初期内容と再初期化用のキー（入力のたびに再マウントしないよう、内容とは独立して管理する）
    const [editorSeed, setEditorSeed] = useState<JSONContent | null>(null);
    const [editorKey, setEditorKey] = useState(0);
    const [forceAdvanced, setForceAdvanced] = useState(false);

    const [smtpSetting, setSmtpSetting] = useState<SmtpSettingState>({
        enabled: false,
        host: '',
        port: '465',
        secure: true,
        user: '',
        password: '',
        fromName: '',
        fromEmail: '',
        hasPassword: false,
    });
    const [smtpState, setSmtpState] = useState<SaveState>('idle');
    const [smtpError, setSmtpError] = useState('');
    const [visitorListSharing, setVisitorListSharing] = useState(false);

    const canEdit = mode !== 'view';

    const { groupId, eventId } = useParams<{ groupId: string; eventId: string }>();

    /** リッチエディタを指定の内容で（再）初期化する */
    const resetEditor = (content: JSONContent | null) => {
        setEditorSeed(content);
        setEditorKey((previous) => previous + 1);
    };

    const handleEditorChange = useCallback(({ json, html }: { json: JSONContent; html: string }) => {
        setCustomJson(json);
        setCustomHtml(html);
    }, []);

    const openAdvancedEditor = () => {
        // 通常モードで入力済みの本文を引き継ぐ
        const seed = customJson ?? plainTextToDocument(mail.body);
        resetEditor(seed);
        setIsOpenEditor(true);
    };

    const loadSmtpSetting = async () => {
        if (!groupId || !eventId) return;
        try {
            const data = await getSmtpSetting(groupId, eventId);

            setSmtpSetting((previous) => ({
                ...previous,
                enabled: Boolean(data.enabled),
                host: data.host ?? '',
                port: data.port !== undefined ? data.port.toString() : '465',
                secure: data.secure ?? true,
                user: data.user ?? '',
                password: '',
                fromName: data.fromName ?? '',
                fromEmail: data.fromEmail ?? '',
                hasPassword: Boolean(data.hasPassword),
            }));
        } catch (e) {
            console.error('Failed to fetch SMTP setting:', e);
        }
    };

    const loadSharingSetting = async () => {
        if (!groupId || !eventId) return;
        try {
            setVisitorListSharing(await getVisitorListSharing(groupId, eventId));
        } catch (e) {
            console.error('Failed to fetch event:', e);
        }
    };

    const handleSaveSmtp = async (): Promise<boolean> => {
        if (!groupId || !eventId) return false;
        if (smtpSetting.enabled) {
            const parsed = Number.parseInt(smtpSetting.port, 10);
            if (Number.isNaN(parsed) || parsed <= 0) {
                setSmtpError('ポート番号を正しく入力してください');
                setSmtpState('error');
                setTimeout(() => setSmtpState('idle'), 1200);
                return false;
            }
        }

        setSmtpState('saving');
        setSmtpError('');
        try {
            const payload = smtpSetting.enabled
                ? {
                    enabled: true,
                    host: smtpSetting.host.trim(),
                    port: Number.parseInt(smtpSetting.port, 10),
                    secure: smtpSetting.secure,
                    user: smtpSetting.user.trim(),
                    password: smtpSetting.password.trim() || undefined,
                    fromName: smtpSetting.fromName.trim() || undefined,
                    fromEmail: smtpSetting.fromEmail.trim() || undefined,
                }
                : { enabled: false };

            const result = await saveSmtpSetting(groupId, eventId, payload);

            if (!result.ok) {
                setSmtpError(result.message);
                setSmtpState('error');
                return false;
            }

            setSmtpState('saved');
            setSmtpSetting((previous) => ({
                ...previous,
                password: '',
                hasPassword: payload.enabled ? (previous.hasPassword || Boolean(payload.password)) : false,
            }));
            return true;
        } catch (e) {
            console.error('Failed to save SMTP setting:', e);
            setSmtpError('送信元設定の保存に失敗しました');
            setSmtpState('error');
            return false;
        } finally {
            setTimeout(() => setSmtpState('idle'), 1200);
        }
    };

    /**
     * メールを保存する。高度な編集を使用している場合は、リッチエディタの最新の内容を保存する。
     *
     * @param custom - 保存するリッチエディタの内容（省略時は同期済みの最新の内容）
     * @returns 保存に成功したかどうか
     */
    const handleSave = async (custom?: { json: JSONContent; html: string }): Promise<boolean> => {
        if (!groupId || !eventId) return false;
        setIsSaving(true);
        try {
            const json = custom?.json ?? customJson;
            const html = custom?.html ?? customHtml;
            const useCustom = (custom !== undefined || isOpenEditor) && json !== null;
            const basePayload: InvitationInput = {
                title: mail.title,
                // 高度な編集の内容もプレーンテキストとして保持しておく（通常モードへの切替時などに利用）
                content: useCustom ? htmlToPlainText(html) : mail.body,
            };
            if (useCustom) {
                basePayload.customJson = json;
                basePayload.customHtml = html || undefined;
            }
            const result = mode === 'create'
                ? await createInvitation(groupId, eventId, basePayload)
                : await updateInvitation(groupId, eventId, basePayload);
            if (!result.ok) {
                console.error('Failed to save mail:', result.message);
                return false;
            }
            if (mode === 'create') setMode('edit');
            if (useCustom) {
                setMail((previous) => ({ ...previous, body: basePayload.content ?? '' }));
                setForceAdvanced(true);
            }
            return true;
        } catch (e) {
            console.error('Failed to save mail:', e);
            return false;
        } finally {
            setIsSaving(false);
        }
    };

    const handleSend = async () => {
        if (!groupId || !eventId) return;
        if (mode !== 'view') {
            const saved = await handleSave();
            if (!saved) {
                alert('メールの保存に失敗しました');
                return;
            }
            const smtpSaved = await handleSaveSmtp();
            if (smtpSetting.enabled && !smtpSaved) return;
        }
        setIsSending(true);
        try {
            const result = await sendInvitation(groupId, eventId);
            if (result.ok) {
                const notice = buildSendFailureNotice(result.data);
                if (notice) alert(notice);
                // 高度な編集で作成したメールは、送信後もリッチエディタのプレビューで本文を表示する
                setMode('view');
            } else {
                console.error('Failed to send mail:', result.message);
                alert('メールの送信に失敗しました');
            }
        } catch (e) {
            console.error('Failed to send mail:', e);
            alert('メールの送信に失敗しました');
        } finally {
            setIsSending(false);
        }
    };

    const switchToNormalMode = async () => {
        if (!canEdit || !groupId || !eventId) return;
        const plain = customHtml ? htmlToPlainText(customHtml) : mail.body;
        setIsSaving(true);
        try {
            if (mode !== 'create') {
                // サーバー側の高度な編集の内容も破棄しないと、送信時に古い本文が使われてしまう
                const result = await updateInvitation(groupId, eventId, {
                    title: mail.title,
                    content: plain,
                    customJson: null,
                });
                if (!result.ok) throw new Error(result.message);
            }
            setMail((previous) => ({ ...previous, body: plain }));
            setCustomJson(null);
            setCustomHtml('');
            setForceAdvanced(false);
            setIsOpenEditor(false);
        } catch (e) {
            console.error('Failed to convert to normal mode:', e);
            alert('通常モードへの切り替えに失敗しました');
        } finally {
            setIsSaving(false);
        }
    };

    useEffect(() => {
        const fetchMail = async () => {
            try {
                const data = await getInvitation(groupId, eventId);

                if (data) {
                    setMail({
                        title: data.title,
                        body: data.content || '',
                    });
                    setCustomJson(data.customJson);
                    setCustomHtml(data.customHtml);
                    setForceAdvanced(Boolean(data.customJson));
                    if (data.customJson) {
                        resetEditor(data.customJson);
                        setIsOpenEditor(true);
                    }
                    if (data.isSent) {
                        setMode('view');
                    } else {
                        setMode('edit');
                    }
                } else {
                    setMode('create');
                }
            } catch (e) {
                console.error('Failed to fetch mail:', e);
                // エラー時は作成モードにフォールバック
                setMode('create');
            }
        };

        if (groupId && eventId) {
            fetchMail();
            void loadSmtpSetting();
            void loadSharingSetting();
        }
    }, [groupId, eventId]);

    // 送信済み（閲覧モード）でも、通常モードで作成したメールは通常の本文表示を使う
    const showEditor = isOpenEditor;

    return (

        <div className="max-w-[1200px] mx-auto px-6 py-6">
            <div className="min-h-screen py-16 px-4">
                <div className="mx-auto bg-white max-w-5xl min-h-[70vh] rounded-none p-8 shadow-md">
                    <header className="mb-6">
                        <h1 className="text-2xl">イベントメール
                            {mode === 'create' && 'の作成'}
                            {mode === 'edit' && 'の編集'}
                            {mode === 'view' && 'の閲覧'}
                        </h1>
                        <div className="mt-3">
                            <Link
                                href={`/event/${groupId}/${eventId}/manage`}
                                className="inline-flex items-center rounded-md border border-gray-200 bg-white px-3 py-2 text-sm font-medium text-gray-700 shadow-sm hover:border-gray-300"
                            >
                                ダッシュボードへ戻る
                            </Link>
                        </div>
                    </header>
                    <section>
                        {/* タイトル */}
                        <div className="mb-4">
                            <label>
                                <div style={{ display: showEditor ? 'none' : 'block' }} >メールタイトル</div>
                                <input
                                    type="text"
                                    value={mail.title}
                                    readOnly={!canEdit || forceAdvanced}
                                    disabled={!canEdit || forceAdvanced}
                                    onChange={(e) =>
                                        setMail({ ...mail, title: e.target.value })
                                    }
                                    className={`
                                        w-full
                                        px-3 py-2
                                        border border-gray-300
                                        rounded-md
                                        bg-white
                                        focus:outline-none
                                        focus:ring-1 focus:ring-blue-500
                                        disabled:bg-gray-100
                                        disabled:border-gray-200
                                        disabled:text-gray-500
                                        disabled:cursor-not-allowed
                                    `}
                                    style={{ display: showEditor ? 'none' : 'block' }}
                                />
                            </label>
                        </div>

                        {/* 本文 */}
                        <div className="mb-4">
                            <label>
                                <div style={{ display: showEditor ? 'none' : 'block' }} >メール本文</div>
                                <textarea
                                    value={mail.body}
                                    readOnly={!canEdit || forceAdvanced}
                                    disabled={!canEdit || forceAdvanced}
                                    onChange={(e) =>
                                        setMail({ ...mail, body: e.target.value })
                                    }
                                    rows={12}
                                    className={`
                                        w-full
                                        px-3 py-2
                                        border border-gray-300
                                        rounded-md
                                        bg-white
                                        focus:outline-none
                                        focus:ring-1 focus:ring-blue-500
                                        disabled:bg-gray-100
                                        disabled:border-gray-200
                                        disabled:text-gray-500
                                        disabled:cursor-not-allowed
                                    `}
                                    style={{ display: showEditor ? 'none' : 'block' }}
                                />
                            </label>
                        </div>
                        {showEditor && (
                            <div className="mb-4">
                                <label className="block text-sm font-medium text-gray-700">メールタイトル</label>
                                <input
                                    type="text"
                                    value={mail.title}
                                    readOnly={!canEdit}
                                    disabled={!canEdit}
                                    onChange={(e) => setMail({ ...mail, title: e.target.value })}
                                    className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-gray-900 shadow-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500 disabled:bg-gray-100 disabled:border-gray-200 disabled:text-gray-500 disabled:cursor-not-allowed"
                                />
                            </div>
                        )}
                        {showEditor && (
                            <RichMailEditor
                                key={editorKey}
                                open={showEditor}
                                initialJson={editorSeed}
                                forcePreview={mode === 'view'}
                                readOnly={mode === 'view'}
                                onChange={handleEditorChange}
                                onSave={async ({ json, html }) => {
                                    if (!canEdit) return;
                                    const saved = await handleSave({ json, html });
                                    alert(saved ? '保存しました' : '保存に失敗しました');
                                }}
                            />
                        )}
                        {forceAdvanced && canEdit && !isOpenEditor && (
                            <p className="mt-2 text-sm text-amber-700">過去に高度な編集で保存されています。編集は「高度な編集」を使用してください。</p>
                        )}
                    </section>

                    {visitorListSharing && (
                        <p className="mt-4 rounded-md border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-800">
                            参加者一覧の共有が有効なため、送信する招待メールには「{VISITOR_LIST_SHARING_NOTICE}」と自動で記載されます。
                        </p>
                    )}

                    <section className="mt-10 rounded-md border border-gray-200 bg-gray-50 p-5">
                        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                            <div>
                                <h2 className="text-lg font-semibold text-gray-900">メール送信元設定</h2>
                                <p className="text-sm text-gray-600">イベントごとにSMTP設定とFromを上書きできます。未設定の場合は既定の接続を利用します。</p>
                            </div>
                            <label className="inline-flex items-center gap-2 text-sm text-gray-700">
                                <input
                                    type="checkbox"
                                    className="h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                                    checked={smtpSetting.enabled}
                                    onChange={(e) => setSmtpSetting((previous) => ({ ...previous, enabled: e.target.checked }))}
                                    disabled={mode === 'view' || isSending || isSaving}
                                />
                                <span>カスタム設定を使用</span>
                            </label>
                        </div>

                        {smtpSetting.enabled ? (
                            <div className="mt-4 grid gap-4 md:grid-cols-2">
                                <div>
                                    <label className="block text-sm font-medium text-gray-700">SMTPホスト</label>
                                    <input
                                        type="text"
                                        value={smtpSetting.host}
                                        onChange={(e) => setSmtpSetting((previous) => ({ ...previous, host: e.target.value }))}
                                        disabled={mode === 'view' || isSending || isSaving}
                                        className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-gray-900 shadow-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500 disabled:bg-gray-100 disabled:border-gray-200 disabled:text-gray-500"
                                        placeholder="smtp.example.com"
                                    />
                                </div>
                                <div className="grid grid-cols-[2fr,1fr] items-end gap-3">
                                    <div>
                                        <label className="block text-sm font-medium text-gray-700">ポート</label>
                                        <input
                                            type="number"
                                            value={smtpSetting.port}
                                            onChange={(e) => setSmtpSetting((previous) => ({ ...previous, port: e.target.value }))}
                                            disabled={mode === 'view' || isSending || isSaving}
                                            className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-gray-900 shadow-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500 disabled:bg-gray-100 disabled:border-gray-200 disabled:text-gray-500"
                                            placeholder="465"
                                        />
                                    </div>
                                    <label className="flex items-center gap-2 text-sm text-gray-700">
                                        <input
                                            type="checkbox"
                                            className="h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                                            checked={smtpSetting.secure}
                                            onChange={(e) => setSmtpSetting((previous) => ({ ...previous, secure: e.target.checked }))}
                                            disabled={mode === 'view' || isSending || isSaving}
                                        />
                                        <span>TLS</span>
                                    </label>
                                </div>
                                <div>
                                    <label className="block text-sm font-medium text-gray-700">ユーザー</label>
                                    <input
                                        type="text"
                                        value={smtpSetting.user}
                                        onChange={(e) => setSmtpSetting((previous) => ({ ...previous, user: e.target.value }))}
                                        disabled={mode === 'view' || isSending || isSaving}
                                        className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-gray-900 shadow-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500 disabled:bg-gray-100 disabled:border-gray-200 disabled:text-gray-500"
                                        placeholder="user@example.com"
                                    />
                                </div>
                                <div>
                                    <label className="block text-sm font-medium text-gray-700">パスワード</label>
                                    <input
                                        type="password"
                                        value={smtpSetting.password}
                                        onChange={(e) => setSmtpSetting((previous) => ({ ...previous, password: e.target.value }))}
                                        disabled={mode === 'view' || isSending || isSaving}
                                        className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-gray-900 shadow-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500 disabled:bg-gray-100 disabled:border-gray-200 disabled:text-gray-500"
                                        placeholder={smtpSetting.hasPassword ? '未入力の場合は変更しません' : 'SMTPパスワード'}
                                    />
                                    {smtpSetting.hasPassword && (
                                        <p className="mt-1 text-xs text-gray-500">空欄のままにすると保存済みのパスワードを保持します。</p>
                                    )}
                                </div>
                                <div>
                                    <label className="block text-sm font-medium text-gray-700">表示名 (From)</label>
                                    <input
                                        type="text"
                                        value={smtpSetting.fromName}
                                        onChange={(e) => setSmtpSetting((previous) => ({ ...previous, fromName: e.target.value }))}
                                        disabled={mode === 'view' || isSending || isSaving}
                                        className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-gray-900 shadow-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500 disabled:bg-gray-100 disabled:border-gray-200 disabled:text-gray-500"
                                        placeholder="Tap'n出欠"
                                    />
                                </div>
                                <div>
                                    <label className="block text-sm font-medium text-gray-700">送信元メールアドレス</label>
                                    <input
                                        type="email"
                                        value={smtpSetting.fromEmail}
                                        onChange={(e) => setSmtpSetting((previous) => ({ ...previous, fromEmail: e.target.value }))}
                                        disabled={mode === 'view' || isSending || isSaving}
                                        className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-gray-900 shadow-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500 disabled:bg-gray-100 disabled:border-gray-200 disabled:text-gray-500"
                                        placeholder="省略時はユーザーを利用"
                                    />
                                    <p className="mt-1 text-xs text-gray-500">空欄の場合はSMTPユーザーを使用します。</p>
                                </div>
                            </div>
                        ) : (
                            <p className="mt-3 text-sm text-gray-600">カスタム設定を無効にすると、標準のサーバーから送信します。</p>
                        )}

                        {smtpError && <p className="mt-3 text-sm text-red-600">{smtpError}</p>}

                        <div className="mt-4 flex flex-wrap items-center gap-3">
                            <button
                                type="button"
                                onClick={() => void handleSaveSmtp()}
                                disabled={mode === 'view' || smtpState === 'saving' || isSaving || isSending}
                                className="inline-flex items-center justify-center rounded-md bg-white px-4 py-2 text-sm font-medium text-blue-600 shadow-sm ring-1 ring-inset ring-blue-200 transition hover:bg-blue-50 disabled:opacity-50"
                            >
                                {smtpState === 'saving' ? '保存中…' : '送信元設定を保存'}
                            </button>
                            <button
                                type="button"
                                onClick={() => setSmtpSetting({
                                    enabled: false,
                                    host: '',
                                    port: '465',
                                    secure: true,
                                    user: '',
                                    password: '',
                                    fromName: '',
                                    fromEmail: '',
                                    hasPassword: false,
                                })}
                                disabled={mode === 'view' || isSaving || isSending}
                                className="inline-flex items-center justify-center rounded-md px-4 py-2 text-sm font-medium text-gray-700 ring-1 ring-inset ring-gray-200 transition hover:bg-gray-100 disabled:opacity-50"
                            >
                                既定設定に戻す
                            </button>
                            {smtpState === 'saved' && (
                                <span className="text-sm text-emerald-600">保存しました</span>
                            )}
                        </div>
                    </section>


                    {/* フッター操作 */}
                    <footer className="mt-4">
                        {mode !== 'view' && (
                            <div className="flex flex-wrap gap-4 items-center">
                                {!forceAdvanced && (
                                    <button
                                        onClick={() => void handleSave()}
                                        disabled={isSaving || isSending}
                                        className={`
                                            inline-flex items-center justify-center
                                            rounded-md px-6 py-2
                                            text-base font-medium text-blue-600
                                            hover:bg-blue-100
                                            disabled:opacity-50
                                        `}
                                    >
                                        保存
                                    </button>
                                )}
                                <button
                                    onClick={() => {
                                        if (isOpenEditor) {
                                            void switchToNormalMode();
                                        } else {
                                            openAdvancedEditor();
                                        }
                                    }}
                                    disabled={isSaving || isSending}
                                    className={`
                                        inline-flex items-center justify-center
                                        rounded-md px-6 py-2
                                        text-base font-medium text-blue-600
                                        hover:bg-blue-100
                                        disabled:opacity-50
                                    `}
                                >
                                    {isOpenEditor ? '通常モードに切り替える' : '高度な編集を開く'}
                                </button>
                                <button
                                    onClick={handleSend}
                                    disabled={isSending || isSaving}
                                    className={`
                                        inline-flex items-center justify-center
                                        rounded-md px-6 py-2
                                        bg-blue-600 text-white
                                        hover:bg-blue-700
                                        disabled:opacity-50
                                    `}
                                >
                                    {isSending ? '送信中…' : 'メール送信'}
                                </button>
                            </div>
                        )}

                        {mode === 'view' && (
                            <div className="flex flex-wrap items-center gap-4">
                                <p style={{ color: '#666' }}>
                                    このメールは送付済みのため編集できません
                                </p>
                                <button
                                    onClick={handleSend}
                                    disabled={isSending}
                                    className="inline-flex items-center justify-center rounded-md bg-blue-600 px-6 py-2 text-base font-medium text-white hover:bg-blue-700 disabled:opacity-50"
                                >
                                    {isSending ? '再送中…' : '再送'}
                                </button>
                            </div>
                        )}
                    </footer>
                </div>
            </div>
        </div>
    );
}
