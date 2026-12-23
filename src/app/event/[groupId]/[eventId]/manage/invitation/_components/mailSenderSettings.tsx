// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useState } from 'react';

import Link from 'next/link';

import { deleteSmtpSetting, saveSmtpSetting } from '../actions';
import { setMyGmailAsSender } from '../gmailActions';
import GmailConnectAlert from '@/components/gmailConnectAlert';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { Checkbox, Field, Input } from '@/components/ui/form';
import { Alert, Message } from '@/components/ui/message';
import { useGmailConnectResult } from '@/hooks/useGmailConnectResult';
import { cn } from '@/lib/utils';
import { buildGmailConnectUrl } from '@/utils/gmailConnectResult';

import type { SmtpSetting } from '../actions';
import type { ActionResult } from '@/utils/action';
import type { EventGmailSetting } from '@/utils/eventGmail';
import type { GmailConnectResult } from '@/utils/gmailConnectResult';
import type { GmailConnection } from '@/utils/gmailConnection';


/** 保存済みの送信元の設定 */
export type MailSenderSetting = {
    smtp: SmtpSetting;
    /** イベントの送信元のGmail（Gmailを送信元にしていない場合は `null`） */
    gmail: EventGmailSetting | null;
    /** ログイン中のユーザーのGmail連携 */
    myGmail: { enabled: boolean; connection: GmailConnection | null };
    /** ログイン中のユーザーのID */
    userId: string;
    /** Googleの画面から戻ったときの結果 */
    connectResult: GmailConnectResult | null;
};

/** 送信元の種類。他の管理者のGmailは、すでに送信元になっている場合にだけ選択肢に表示する */
type SenderType = 'default' | 'smtp' | 'myGmail' | 'otherGmail';

type SmtpForm = {
    host: string;
    port: string;
    secure: boolean;
    user: string;
    password: string;
    fromName: string;
    fromEmail: string;
};

function getSavedType({ smtp, gmail, userId }: MailSenderSetting): SenderType {
    if (gmail) return gmail.connectedBy.id === userId ? 'myGmail' : 'otherGmail';
    return smtp.enabled ? 'smtp' : 'default';
}

function toSmtpForm(setting: SmtpSetting): SmtpForm {
    return {
        host: setting.host ?? '',
        port: setting.port?.toString() ?? '465',
        secure: setting.secure ?? true,
        user: setting.user ?? '',
        password: '',
        fromName: setting.fromName ?? '',
        fromEmail: setting.fromEmail ?? '',
    };
}


/**
 * 送信元の設定の入力内容を管理する。
 *
 * 入力していない項目には保存済みの値を使い、保存や再取得の結果がそのまま画面に反映されるようにする。
 *
 * @param groupId - グループID
 * @param eventId - イベントID
 * @param setting - 保存済みの設定
 * @returns 入力内容と、保存などの操作
 */
export function useMailSenderSettings(groupId: string, eventId: string, setting: MailSenderSetting) {
    const savedType = getSavedType(setting);
    const [connectResult, dismissConnectResult] = useGmailConnectResult(setting.connectResult);
    // 連携のために画面を離れる前は、Gmailを選んでいた
    const [selectedType, setSelectedType] = useState<SenderType | null>(
        setting.connectResult && setting.myGmail.enabled ? 'myGmail' : null,
    );
    const [smtpEdits, setSmtpEdits] = useState<Partial<SmtpForm>>({});
    const [editedGmailName, setEditedGmailName] = useState<string | null>(null);
    const [isSaving, setIsSaving] = useState(false);
    // 保存に成功したときの、保存前の設定（再取得した設定が届くまでの間だけ保持する）
    const [replacedSetting, setReplacedSetting] = useState<MailSenderSetting | null>(null);
    const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);

    // 一瞬だけ以前の設定に戻って見えないよう、再取得した設定が届いてから入力内容を破棄する
    if (replacedSetting && replacedSetting !== setting) {
        setReplacedSetting(null);
        setSelectedType(null);
        setSmtpEdits({});
        setEditedGmailName(null);
    }

    const type = selectedType ?? savedType;
    const smtpForm = { ...toSmtpForm(setting.smtp), ...smtpEdits };
    const gmailName = editedGmailName ?? (savedType === 'myGmail' ? setting.gmail?.fromName : null) ?? '';
    const isDirty = type !== savedType
        || (type === 'smtp' && Object.keys(smtpEdits).length > 0)
        || (type === 'myGmail' && editedGmailName !== null);

    const saveSmtp = async (): Promise<ActionResult> => {
        const port = Number(smtpForm.port);
        if (!Number.isInteger(port) || port <= 0) return { ok: false, message: 'ポート番号を正しく入力してください' };
        const [host, user, password] = [smtpForm.host.trim(), smtpForm.user.trim(), smtpForm.password.trim()];
        if (!host || !user || (!password && !setting.smtp.hasPassword)) {
            return { ok: false, message: 'SMTPホスト、ユーザー、パスワードを入力してください' };
        }
        return saveSmtpSetting(groupId, eventId, {
            enabled: true,
            host,
            port,
            secure: smtpForm.secure,
            user,
            password: password || undefined,
            fromName: smtpForm.fromName.trim(),
            fromEmail: smtpForm.fromEmail.trim(),
        });
    };

    const saveSelected = async (): Promise<ActionResult> => {
        if (type === 'default') return saveSmtpSetting(groupId, eventId, { enabled: false });
        if (type === 'smtp') return saveSmtp();
        if (type === 'myGmail') return setMyGmailAsSender(groupId, eventId, gmailName);
        // 他の管理者のGmailは、現在の設定を続けることしかできない
        return { ok: true, data: undefined };
    };

    /** 操作を実行し、成功したら入力内容を破棄して、保存済みの値の表示に戻す */
    const run = async (action: () => Promise<ActionResult>, successMessage: string, errorMessage: string) => {
        setIsSaving(true);
        setResult(null);
        dismissConnectResult();
        let actionResult: ActionResult;
        try {
            actionResult = await action();
        } catch (e) {
            console.error(errorMessage, e);
            actionResult = { ok: false, message: errorMessage };
        }
        const outcome = actionResult.ok ? { ok: true, message: successMessage } : actionResult;
        if (outcome.ok) setReplacedSetting(setting);
        setResult(outcome);
        setIsSaving(false);
        return outcome;
    };

    return {
        setting,
        savedType,
        type,
        smtpForm,
        gmailName,
        isDirty,
        isSaving: isSaving || replacedSetting !== null,
        result,
        connectResult,
        selectType: (next: SenderType) => {
            setSelectedType(next === savedType ? null : next);
            setResult(null);
            dismissConnectResult();
        },
        editSmtp: (edits: Partial<SmtpForm>) => {
            setSmtpEdits((previous) => ({ ...previous, ...edits }));
            setResult(null);
        },
        editGmailName: (name: string) => {
            setEditedGmailName(name);
            setResult(null);
        },
        save: () => run(saveSelected, '送信元を保存しました', '送信元の設定を保存できませんでした'),
        deleteSmtp: () => run(
            () => deleteSmtpSetting(groupId, eventId),
            '保存したSMTPの設定を削除しました',
            'SMTPの設定を削除できませんでした',
        ),
    };
}

type MailSenderSettings = ReturnType<typeof useMailSenderSettings>;


/** イベントのメールの送信元を選ぶ設定 */
export default function MailSenderSettings({ sender, connectReturnPath, disabled, onBeforeConnect }: {
    sender: MailSenderSettings;
    /** Gmailを連携した後に戻るパス */
    connectReturnPath: string;
    disabled: boolean;
    /** Gmailの連携のために画面を離れる前に呼び出す。`false` を返すと移動を中止する */
    onBeforeConnect: () => Promise<boolean>;
}) {
    const { setting, savedType, type, result } = sender;
    const { gmail, myGmail } = setting;
    const isDisabled = disabled || sender.isSaving;
    const isMyGmailReady = myGmail.enabled && myGmail.connection !== null && !myGmail.connection.isInvalidated;
    const canSave = type !== 'myGmail' || isMyGmailReady;

    const options: Array<{ type: SenderType; label: string; description: string }> = [
        { type: 'default', label: '既定', description: 'Tap\'n出欠のアドレスから送信します。' },
        { type: 'smtp', label: '独自のSMTPサーバー', description: '団体などのメールサーバーとアドレスを使って送信します。' },
    ];
    if (gmail && savedType === 'otherGmail') {
        options.push({
            type: 'otherGmail',
            label: `${gmail.connectedBy.name}さんのGmail`,
            description: '現在の送信元です。ほかの送信元に変更すると、本人以外は元に戻せません。',
        });
    }
    if (myGmail.enabled || savedType === 'myGmail') {
        options.push({
            type: 'myGmail',
            label: savedType === 'otherGmail' ? '自分のGmail' : 'Gmail',
            description: '自分が連携したGmailのアドレスから送信します。',
        });
    }

    return (
        <Card as="section" id="mail-sender" aria-label="送信元の設定" className="scroll-mt-4 space-y-4">
            <CardHeader
                title="送信元の設定"
                description="招待・リマインド・お知らせなど、このイベントのメールの送信元です。"
            />

            {gmail?.problem && (
                <Alert tone="error">
                    <p className="font-bold">現在の設定では、メールを送信できません</p>
                    <p>{gmail.problem}。</p>
                    {savedType === 'otherGmail' && (
                        <p>このGmailは、{gmail.connectedBy.name}さんが連携したものです。</p>
                    )}
                </Alert>
            )}

            <fieldset disabled={isDisabled}>
                <legend className="sr-only">送信元</legend>
                <div className="space-y-1">
                    {options.map((option) => (
                        <label
                            key={option.type}
                            className={cn(
                                'flex cursor-pointer items-start gap-3 rounded-md px-3 py-2.5 text-sm',
                                'hover:bg-muted has-checked:bg-accent',
                                'has-focus-visible:outline-2 has-focus-visible:outline-ring',
                                'has-disabled:cursor-not-allowed has-disabled:opacity-60',
                            )}
                        >
                            <input
                                type="radio"
                                name="mail-sender"
                                value={option.type}
                                checked={type === option.type}
                                onChange={() => sender.selectType(option.type)}
                                className="mt-0.5 h-4 w-4 shrink-0 accent-primary outline-none"
                            />
                            <span className="min-w-0">
                                <span className="block font-bold wrap-anywhere">{option.label}</span>
                                <span className="block text-xs leading-relaxed text-muted-foreground">
                                    {option.description}
                                </span>
                            </span>
                        </label>
                    ))}
                </div>
            </fieldset>

            {type === 'smtp' && <SmtpFields sender={sender} disabled={isDisabled} />}
            {type === 'otherGmail' && gmail && (
                <dl className="space-y-1 text-sm">
                    {gmail.email && <SenderFact label="アドレス" value={gmail.email} />}
                    <SenderFact label="差出人の名前" value={gmail.fromName ?? 'Tap\'n出欠'} />
                </dl>
            )}
            {type === 'myGmail' && (
                <MyGmailFields
                    sender={sender}
                    connectReturnPath={connectReturnPath}
                    disabled={isDisabled}
                    onBeforeConnect={onBeforeConnect}
                />
            )}

            {type !== 'otherGmail' && (
                <div className="flex flex-wrap items-center gap-3">
                    <Button variant="secondary" onClick={() => void sender.save()} disabled={isDisabled || !canSave}>
                        {sender.isSaving ? '保存中…' : '送信元を保存'}
                    </Button>
                    {sender.isDirty && !sender.isSaving && !result && (
                        <Message tone="muted">変更はまだ保存されていません</Message>
                    )}
                    {result && (
                        <Message tone={result.ok ? 'success' : 'error'} role={result.ok ? 'status' : 'alert'}>
                            {result.message}
                        </Message>
                    )}
                </div>
            )}
        </Card>
    );
}


function SenderFact({ label, value }: { label: string; value: string }) {
    return (
        <div className="flex flex-wrap gap-x-3">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="font-bold wrap-anywhere">{value}</dd>
        </div>
    );
}


/** 独自のSMTPサーバーの設定 */
function SmtpFields({ sender, disabled }: { sender: MailSenderSettings; disabled: boolean }) {
    const { smtpForm: form, editSmtp } = sender;
    const { hasPassword } = sender.setting.smtp;

    const handleDelete = () => {
        const isInUse = sender.savedType === 'smtp';
        if (!globalThis.confirm(
            `保存したSMTPの設定とパスワードを削除しますか？${isInUse ? '\n送信元は「既定」に変わります。' : ''}`,
        )) return;
        void sender.deleteSmtp();
    };

    return (
        <div className="grid gap-4 md:grid-cols-2">
            <Field label="SMTPホスト">
                <Input
                    type="text"
                    value={form.host}
                    onChange={(e) => editSmtp({ host: e.target.value })}
                    disabled={disabled}
                    placeholder="smtp.example.com"
                />
            </Field>
            <div className="grid grid-cols-[2fr_1fr] items-end gap-3">
                <Field label="ポート">
                    <Input
                        type="number"
                        value={form.port}
                        onChange={(e) => editSmtp({ port: e.target.value })}
                        disabled={disabled}
                        placeholder="465"
                    />
                </Field>
                <Checkbox
                    checked={form.secure}
                    onChange={(e) => editSmtp({ secure: e.target.checked })}
                    disabled={disabled}
                >
                    TLS
                </Checkbox>
            </div>
            <Field label="ユーザー">
                <Input
                    type="text"
                    value={form.user}
                    onChange={(e) => editSmtp({ user: e.target.value })}
                    disabled={disabled}
                    placeholder="user@example.com"
                />
            </Field>
            <Field
                label="パスワード"
                hint={hasPassword && '空欄のままにすると保存済みのパスワードを保持します。ホスト、ポート、TLSを変更する場合は、入力し直してください。'}
            >
                <Input
                    type="password"
                    value={form.password}
                    onChange={(e) => editSmtp({ password: e.target.value })}
                    disabled={disabled}
                    placeholder={hasPassword ? '未入力の場合は変更しません' : 'SMTPパスワード'}
                />
            </Field>
            <Field label="差出人の名前">
                <Input
                    type="text"
                    value={form.fromName}
                    onChange={(e) => editSmtp({ fromName: e.target.value })}
                    disabled={disabled}
                    placeholder="Tap'n出欠"
                />
            </Field>
            <Field label="送信元メールアドレス" hint="空欄の場合はSMTPユーザーを使用します。">
                <Input
                    type="email"
                    value={form.fromEmail}
                    onChange={(e) => editSmtp({ fromEmail: e.target.value })}
                    disabled={disabled}
                    placeholder="省略時はユーザーを利用"
                />
            </Field>
            {hasPassword && (
                <Button
                    variant="danger"
                    size="sm"
                    className="-ml-3 justify-self-start"
                    onClick={handleDelete}
                    disabled={disabled}
                >
                    保存したSMTPの設定を削除
                </Button>
            )}
        </div>
    );
}


/** 自分のGmailを送信元にする設定 */
function MyGmailFields({ sender, connectReturnPath, disabled, onBeforeConnect }: {
    sender: MailSenderSettings;
    connectReturnPath: string;
    disabled: boolean;
    onBeforeConnect: () => Promise<boolean>;
}) {
    const { connectResult, isDirty } = sender;
    const { enabled, connection } = sender.setting.myGmail;
    // 機能が無効なサーバーでは連携できない（原因は `problem` として表示している）
    if (!enabled) return null;

    const connectUrl = buildGmailConnectUrl(connectReturnPath);
    const handleConnect = async (event: React.MouseEvent) => {
        event.preventDefault();
        if (!disabled && await onBeforeConnect()) globalThis.location.assign(connectUrl);
    };

    return (
        <div className="space-y-4">
            {connectResult && (
                <GmailConnectAlert result={connectResult}>
                    {connectResult === 'connected' && isDirty
                        && '。「送信元を保存」を押すと、このGmailから送信するようになります。'}
                </GmailConnectAlert>
            )}

            {connection && !connection.isInvalidated ? (
                <>
                    <div className="text-sm">
                        <dl><SenderFact label="連携中のGmail" value={connection.email} /></dl>
                        <p className="mt-1 text-xs text-muted-foreground">
                            別のGmailへの変更や連携の解除は、
                            <Link href="/settings#gmail" className="text-primary underline">設定</Link>
                            でできます。
                        </p>
                    </div>
                    <Field label="差出人の名前" className="md:w-1/2">
                        <Input
                            type="text"
                            value={sender.gmailName}
                            maxLength={120}
                            onChange={(e) => sender.editGmailName(e.target.value)}
                            disabled={disabled}
                            placeholder="Tap'n出欠"
                        />
                    </Field>
                </>
            ) : (
                <div className="space-y-3">
                    <Message>
                        {connection
                            ? `${connection.email} との連携が切れています。もう一度連携してください。`
                            : '送信元にするには、先に自分のGmailを連携してください。'}
                    </Message>
                    <Message tone="muted">
                        許可を求めるのはメールの送信とアドレスの確認だけで、受信したメールは読みません。
                    </Message>
                    <a
                        href={connectUrl}
                        onClick={(event) => void handleConnect(event)}
                        aria-disabled={disabled}
                        className={cn(buttonVariants(), disabled && 'cursor-not-allowed opacity-50')}
                    >
                        {connection ? 'Gmailを連携し直す' : 'Gmailを連携'}
                    </a>
                </div>
            )}
        </div>
    );
}
