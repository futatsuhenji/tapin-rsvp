// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-FileCopyrightText: 2026 iise2xqyz <iise2xqyz@gmail.com>
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import RichMailEditor from '@/components/richMailEditor';
import { Page, PageHeader } from '@/components/page';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { Checkbox, Field, Input, Textarea } from '@/components/ui/form';
import { Alert, Message } from '@/components/ui/message';

import { plainTextToDocument } from '@/hooks/useRichMailEditor';
import { buildInvitationPreview } from '@/utils/mailTemplates';
import { htmlToPlainText } from '@/utils/mailText';
import { VISITOR_LIST_SHARING_NOTICE } from '@/utils/visitorListSharing';
import type { JSONContent } from '@tiptap/react';
import type { SaveState } from '@/utils/uiState';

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

const MODE_DESCRIPTIONS: Record<Mode, string> = {
    create: 'まだ保存されていません。作成して送信すると、参加者全員に届きます。',
    edit: '下書きを保存済みです。送信すると、参加者全員に届きます。',
    view: '送信済みのため、内容は変更できません。',
};

type EventMail = {
    title: string;
    body: string;
};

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

const DEFAULT_SMTP_SETTING: SmtpSettingState = {
    enabled: false,
    host: '',
    port: '465',
    secure: true,
    user: '',
    password: '',
    fromName: '',
    fromEmail: '',
    hasPassword: false,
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
    const [saveState, setSaveState] = useState<SaveState>('idle');
    const [isOpenEditor, setIsOpenEditor] = useState(false);
    // リッチエディタの最新の内容（エディタから随時同期される）
    const [customJson, setCustomJson] = useState<JSONContent | null>(null);
    const [customHtml, setCustomHtml] = useState('');
    // リッチエディタの初期内容と再初期化用のキー（入力のたびに再マウントしないよう、内容とは独立して管理する）
    const [editorSeed, setEditorSeed] = useState<JSONContent | null>(null);
    const [editorKey, setEditorKey] = useState(0);
    const [forceAdvanced, setForceAdvanced] = useState(false);

    const [smtpSetting, setSmtpSetting] = useState<SmtpSettingState>(DEFAULT_SMTP_SETTING);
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
        setSaveState('idle');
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
     * @returns 保存に成功したかどうか
     */
    const handleSave = async (): Promise<boolean> => {
        if (!groupId || !eventId) return false;
        setIsSaving(true);
        try {
            const useCustom = isOpenEditor && customJson !== null;
            const basePayload: InvitationInput = {
                title: mail.title,
                // 高度な編集の内容もプレーンテキストとして保持しておく（通常モードへの切替時などに利用）
                content: useCustom ? htmlToPlainText(customHtml) : mail.body,
            };
            if (useCustom) {
                basePayload.customJson = customJson;
                basePayload.customHtml = customHtml || undefined;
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

    const handleSaveClick = async () => {
        setSaveState('saving');
        setSaveState(await handleSave() ? 'saved' : 'error');
    };

    const handleSend = async () => {
        setSaveState('idle');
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
        if (!globalThis.confirm('文字の書式や画像、リンク先は失われます。通常モードに切り替えますか？')) return;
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

    const changeSmtpSetting = <K extends keyof SmtpSettingState>(key: K, value: SmtpSettingState[K]) => {
        setSmtpSetting((previous) => ({ ...previous, [key]: value }));
    };

    const isBusy = isSaving || isSending;
    const isSmtpDisabled = !canEdit || isBusy;
    // 高度な編集で保存したメールは、リッチエディタを開いているときのみ編集できる
    const isMailDisabled = !canEdit || (forceAdvanced && !isOpenEditor);

    return (
        <Page width="4xl" className="space-y-6">
            <PageHeader title="招待メール" description={MODE_DESCRIPTIONS[mode]} />

            <Card as="section" aria-label="メールの内容" className="space-y-5">
                <Field label="件名">
                    <Input
                        type="text"
                        value={mail.title}
                        disabled={isMailDisabled}
                        onChange={(e) => {
                            setMail({ ...mail, title: e.target.value });
                            setSaveState('idle');
                        }}
                    />
                </Field>

                {/* 送信済み（閲覧モード）でも、通常モードで作成したメールは通常の本文表示を使う */}
                {isOpenEditor ? (
                    <RichMailEditor
                        key={editorKey}
                        initialJson={editorSeed}
                        readOnly={!canEdit}
                        onChange={handleEditorChange}
                        renderPreview={(html) => buildInvitationPreview({
                            content: '',
                            customHtml: html,
                            allowVisitorListSharing: visitorListSharing,
                        })}
                    />
                ) : (
                    <Field label="メール本文">
                        <Textarea
                            value={mail.body}
                            disabled={isMailDisabled}
                            onChange={(e) => {
                                setMail({ ...mail, body: e.target.value });
                                setSaveState('idle');
                            }}
                            rows={12}
                        />
                    </Field>
                )}
                {forceAdvanced && canEdit && !isOpenEditor && (
                    <Message tone="warn">過去に高度な編集で保存されています。編集は「高度な編集」を使用してください。</Message>
                )}
                {canEdit && (
                    <Button
                        variant="ghost"
                        size="sm"
                        className="-ml-3"
                        onClick={() => {
                            if (isOpenEditor) {
                                void switchToNormalMode();
                            } else {
                                openAdvancedEditor();
                            }
                        }}
                        disabled={isBusy}
                    >
                        {isOpenEditor ? '文字だけの編集に切り替える' : '高度な編集を開く（書式・画像・リンク）'}
                    </Button>
                )}
            </Card>

            {visitorListSharing && (
                <Alert tone="info">
                    参加者一覧の共有が有効なため、送信する招待メールには「{VISITOR_LIST_SHARING_NOTICE}」と自動で記載されます。
                </Alert>
            )}

            <Card as="section" aria-label="送信元の設定">
                <CardHeader
                    title="送信元の設定"
                    description="このイベントのメールを、独自のSMTPサーバーとメールアドレスから送信できます。"
                >
                    <Checkbox
                        checked={smtpSetting.enabled}
                        onChange={(e) => changeSmtpSetting('enabled', e.target.checked)}
                        disabled={isSmtpDisabled}
                    >
                        独自のSMTPサーバーを使う
                    </Checkbox>
                </CardHeader>

                {smtpSetting.enabled ? (
                    <div className="mt-4 grid gap-4 md:grid-cols-2">
                        <Field label="SMTPホスト">
                            <Input
                                type="text"
                                value={smtpSetting.host}
                                onChange={(e) => changeSmtpSetting('host', e.target.value)}
                                disabled={isSmtpDisabled}
                                placeholder="smtp.example.com"
                            />
                        </Field>
                        <div className="grid grid-cols-[2fr_1fr] items-end gap-3">
                            <Field label="ポート">
                                <Input
                                    type="number"
                                    value={smtpSetting.port}
                                    onChange={(e) => changeSmtpSetting('port', e.target.value)}
                                    disabled={isSmtpDisabled}
                                    placeholder="465"
                                />
                            </Field>
                            <Checkbox
                                checked={smtpSetting.secure}
                                onChange={(e) => changeSmtpSetting('secure', e.target.checked)}
                                disabled={isSmtpDisabled}
                            >
                                TLS
                            </Checkbox>
                        </div>
                        <Field label="ユーザー">
                            <Input
                                type="text"
                                value={smtpSetting.user}
                                onChange={(e) => changeSmtpSetting('user', e.target.value)}
                                disabled={isSmtpDisabled}
                                placeholder="user@example.com"
                            />
                        </Field>
                        <Field
                            label="パスワード"
                            hint={smtpSetting.hasPassword && '空欄のままにすると保存済みのパスワードを保持します。'}
                        >
                            <Input
                                type="password"
                                value={smtpSetting.password}
                                onChange={(e) => changeSmtpSetting('password', e.target.value)}
                                disabled={isSmtpDisabled}
                                placeholder={smtpSetting.hasPassword ? '未入力の場合は変更しません' : 'SMTPパスワード'}
                            />
                        </Field>
                        <Field label="表示名 (From)">
                            <Input
                                type="text"
                                value={smtpSetting.fromName}
                                onChange={(e) => changeSmtpSetting('fromName', e.target.value)}
                                disabled={isSmtpDisabled}
                                placeholder="Tap'n出欠"
                            />
                        </Field>
                        <Field
                            label="送信元メールアドレス"
                            hint="空欄の場合はSMTPユーザーを使用します。"
                        >
                            <Input
                                type="email"
                                value={smtpSetting.fromEmail}
                                onChange={(e) => changeSmtpSetting('fromEmail', e.target.value)}
                                disabled={isSmtpDisabled}
                                placeholder="省略時はユーザーを利用"
                            />
                        </Field>
                    </div>
                ) : (
                    <Message tone="muted" className="mt-3">Tap&apos;n出欠の標準のサーバーから送信します。</Message>
                )}

                {smtpError && <Message tone="error" className="mt-3">{smtpError}</Message>}

                <div className="mt-4 flex flex-wrap items-center gap-3">
                    <Button
                        variant="secondary"
                        onClick={() => void handleSaveSmtp()}
                        disabled={isSmtpDisabled || smtpState === 'saving'}
                    >
                        {smtpState === 'saving' ? '保存中…' : '送信元設定を保存'}
                    </Button>
                    <Button
                        variant="ghost"
                        onClick={() => setSmtpSetting(DEFAULT_SMTP_SETTING)}
                        disabled={isSmtpDisabled}
                    >
                        既定設定に戻す
                    </Button>
                    {smtpState === 'saved' && <Message tone="success">保存しました</Message>}
                </div>
            </Card>

            <footer className="flex flex-wrap items-center gap-3">
                {canEdit ? (
                    <>
                        <Button
                            variant="secondary"

                            onClick={() => void handleSaveClick()}
                            disabled={isBusy || isMailDisabled}
                        >
                            {saveState === 'saving' ? '保存中…' : '下書きを保存'}
                        </Button>
                        <Button onClick={handleSend} disabled={isBusy}>
                            {isSending ? '送信中…' : '保存して参加者に送信'}
                        </Button>
                        <div role="status">
                            {saveState === 'saved' && <Message tone="success">メールを保存しました</Message>}
                            {saveState === 'error' && <Message tone="error">メールの保存に失敗しました</Message>}
                        </div>
                    </>
                ) : (
                    <>
                        <Message tone="muted">再送すると、参加者全員にもう一度メールが届きます。</Message>
                        <Button onClick={handleSend} disabled={isSending}>
                            {isSending ? '再送中…' : '招待メールを再送'}
                        </Button>
                    </>
                )}
            </footer>
        </Page>
    );
}
