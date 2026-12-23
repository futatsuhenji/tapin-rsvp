// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-FileCopyrightText: 2026 iise2xqyz <iise2xqyz@gmail.com>
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useCallback, useState } from 'react';
import { useRouter } from 'next/navigation';
import RichMailEditor from '@/components/richMailEditor';
import SendingNotice from '@/components/sendingNotice';
import { Page, PageHeader } from '@/components/page';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Field, Input, Textarea } from '@/components/ui/form';
import { Alert, Message } from '@/components/ui/message';

import { plainTextToDocument } from '@/hooks/useRichMailEditor';
import { buildInvitationPreview } from '@/utils/mailTemplates';
import { htmlToPlainText } from '@/utils/mailText';
import { VISITOR_LIST_SHARING_NOTICE } from '@/utils/visitorListSharing';
import type { JSONContent } from '@tiptap/react';
import type { SaveState } from '@/utils/uiState';

import {
    createInvitation,
    sendInvitation,
    updateInvitation,
} from '../actions';
import MailSenderSettings, { useMailSenderSettings } from './mailSenderSettings';
import type { MailSenderSetting } from './mailSenderSettings';
import type { Invitation, InvitationInput, SendSummary } from '../actions';

/**
 * - create: 未作成
 * - edit: 保存済み
 * - view: 送付済み
 */
type Mode = 'create' | 'edit' | 'view';

const MODE_DESCRIPTIONS: Record<Mode, string> = {
    create: 'まだ保存されていません。',
    edit: '下書きを保存済みです。',
    view: '送信済みのため、内容は変更できません。',
};

type EventMail = {
    title: string;
    body: string;
};

function getInitialMode(invitation: Invitation | null): Mode {
    if (!invitation) return 'create';
    return invitation.isSent ? 'view' : 'edit';
}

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
        notices.push(`${temporaryFailures}件のメール送信に失敗しました。${summary.senderProblem ?? '時間をおいて再送してください'}。`);
    }
    return notices.length > 0 ? notices.join('\n') : null;
}

/** 招待メールの作成・送信と、送信元の設定 */
export default function InvitationEditor({ groupId, eventId, invitation, senderSetting, visitorListSharing }: {
    groupId: string;
    eventId: string;
    /** 保存済みの招待メール（未作成の場合は null） */
    invitation: Invitation | null;
    /** 保存済みの送信元の設定 */
    senderSetting: MailSenderSetting;
    /** 出席者の一覧の共有が有効か */
    visitorListSharing: boolean;
}) {
    const router = useRouter();
    const [mode, setMode] = useState<Mode>(getInitialMode(invitation));

    const [mail, setMail] = useState<EventMail>({
        title: invitation?.title ?? '',
        body: invitation?.content ?? '',
    });
    const [hasUnsavedMail, setHasUnsavedMail] = useState(false);
    const [isSaving, setIsSaving] = useState(false);
    const [isSending, setIsSending] = useState(false);
    const [saveState, setSaveState] = useState<SaveState>('idle');
    const [isOpenEditor, setIsOpenEditor] = useState(Boolean(invitation?.customJson));
    // リッチエディタの最新の内容（エディタから随時同期される）
    const [customJson, setCustomJson] = useState<JSONContent | null>(invitation?.customJson ?? null);
    const [customHtml, setCustomHtml] = useState(invitation?.customHtml ?? '');
    // リッチエディタの初期内容と再初期化用のキー（入力のたびに再マウントしないよう、内容とは独立して管理する）
    const [editorSeed, setEditorSeed] = useState<JSONContent | null>(invitation?.customJson ?? null);
    const [editorKey, setEditorKey] = useState(0);
    const [forceAdvanced, setForceAdvanced] = useState(Boolean(invitation?.customJson));

    const sender = useMailSenderSettings(groupId, eventId, senderSetting);

    const canEdit = mode !== 'view';

    const handleEditorChange = useCallback(({ json, html }: { json: JSONContent; html: string }) => {
        setCustomJson(json);
        setCustomHtml(html);
        setHasUnsavedMail(true);
        setSaveState('idle');
    }, []);

    const openAdvancedEditor = () => {
        // 通常モードで入力済みの本文を引き継ぐ
        setEditorSeed(customJson ?? plainTextToDocument(mail.body));
        setEditorKey((previous) => previous + 1);
        setIsOpenEditor(true);
    };

    /**
     * メールを保存する。高度な編集を使用している場合は、リッチエディタの最新の内容を保存する。
     *
     * @returns 保存に成功したかどうか
     */
    const handleSave = async (): Promise<boolean> => {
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
            setHasUnsavedMail(false);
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
        if (mode !== 'view') {
            const saved = await handleSave();
            if (!saved) {
                alert('メールの保存に失敗しました');
                return;
            }
        }
        // 画面で選んでいる送信元と、実際の送信元が食い違わないようにする
        if (sender.isDirty) {
            const senderResult = await sender.save();
            if (!senderResult.ok) {
                alert(`送信元を保存できなかったため、送信しませんでした。\n${senderResult.message}`);
                return;
            }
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
                alert(result.message);
                // 送信時に見つかった送信元の問題を、送信元の設定にも表示する
                router.refresh();
            }
        } catch (e) {
            console.error('Failed to send mail:', e);
            alert('メールの送信に失敗しました');
        } finally {
            setIsSending(false);
        }
    };

    /** Gmailの連携のために画面を離れる前に、編集中のメールを下書きとして保存する */
    const handleBeforeConnect = async (): Promise<boolean> => {
        if (!canEdit || !hasUnsavedMail || await handleSave()) return true;
        return globalThis.confirm('編集中のメールを保存できませんでした。編集した内容を破棄して、連携に進みますか？');
    };

    const switchToNormalMode = async () => {
        if (!canEdit) return;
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

    const isBusy = isSaving || isSending || sender.isSaving;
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
                            setHasUnsavedMail(true);
                            setSaveState('idle');
                        }}
                    />
                </Field>

                {/* 送信済み（閲覧モード）でも、通常モードで作成したメールは通常の本文表示を使う */}
                {isOpenEditor ? (
                    <RichMailEditor
                        key={editorKey}
                        initialJson={editorSeed}
                        initialHtml={customHtml}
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
                                setHasUnsavedMail(true);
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

            <MailSenderSettings
                sender={sender}
                connectReturnPath={`/event/${groupId}/${eventId}/manage/invitation#mail-sender`}
                disabled={isBusy}
                onBeforeConnect={handleBeforeConnect}
            />

            {isSending && <SendingNotice />}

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
                        <Button onClick={handleSend} disabled={isBusy}>
                            {isSending ? '再送中…' : '招待メールを再送'}
                        </Button>
                    </>
                )}
            </footer>
        </Page>
    );
}
