// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useState } from 'react';

import { disconnectGmail } from '../gmailActions';
import GmailConnectAlert from '@/components/gmailConnectAlert';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { Alert, Message } from '@/components/ui/message';
import { useGmailConnectResult } from '@/hooks/useGmailConnectResult';
import { cn } from '@/lib/utils';
import { formatDateTime } from '@/utils/dateTime';
import { buildGmailConnectUrl } from '@/utils/gmailConnectResult';

import type { GmailConnectResult } from '@/utils/gmailConnectResult';
import type { GmailConnection } from '@/utils/gmailConnection';

const CONNECT_URL = buildGmailConnectUrl('/settings#gmail');

/** Google側でアプリの許可を確認・削除するページ */
const GOOGLE_CONNECTIONS_URL = 'https://myaccount.google.com/connections';

type Notice = 'disconnected' | 'notRevoked' | 'failed';

/** メールの送信元にするGmailの連携 */
export default function GmailSettings({ connection, connectResult: initialConnectResult }: {
    /** 連携の状態（連携していない場合は `null`） */
    connection: GmailConnection | null;
    /** Googleの画面から戻ったときの結果 */
    connectResult: GmailConnectResult | null;
}) {
    const [isBusy, setIsBusy] = useState(false);
    const [notice, setNotice] = useState<Notice | null>(null);
    const [connectResult, dismissConnectResult] = useGmailConnectResult(initialConnectResult);

    const handleDisconnect = async () => {
        if (!globalThis.confirm(
            'Gmailの連携を解除しますか？\nこのGmailを送信元にしているイベントでは、送信元を変更するまでメールを送れなくなります。',
        )) return;
        setIsBusy(true);
        setNotice(null);
        dismissConnectResult();
        try {
            const result = await disconnectGmail();
            if (!result.ok) throw new Error(result.message);
            setNotice(result.data.revoked ? 'disconnected' : 'notRevoked');
        } catch (e) {
            console.error(e);
            setNotice('failed');
        } finally {
            setIsBusy(false);
        }
    };

    return (
        <Card as="section" id="gmail" className="scroll-mt-4 space-y-4">
            <CardHeader
                title="Gmail連携"
                description="自分が管理するイベントのメールを、自分のGmailから送れるようになります。許可を求めるのはメールの送信とアドレスの確認だけで、受信したメールは読みません。"
            />

            {connectResult && <GmailConnectAlert result={connectResult} />}
            {notice === 'disconnected' && <Alert tone="success" role="status">Gmailの連携を解除しました</Alert>}
            {notice === 'failed' && <Alert tone="error">Gmailの連携を解除できませんでした</Alert>}
            {notice === 'notRevoked' && (
                <Alert tone="warn" role="status">
                    連携は解除しましたが、Google側の許可を取り消せませんでした。
                    <a href={GOOGLE_CONNECTIONS_URL} target="_blank" rel="noreferrer" className="font-bold underline">
                        Googleアカウントの接続の管理画面
                    </a>
                    を開いて、Tap&apos;n出欠を削除してください。
                </Alert>
            )}

            {connection ? (
                <>
                    <div className="border-t pt-4">
                        <p className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-bold wrap-anywhere">{connection.email}</span>
                            {connection.isInvalidated
                                ? <Badge tone="red">連携が切れています</Badge>
                                : <Badge tone="green">連携中</Badge>}
                        </p>
                        <p className="mt-1 text-xs text-muted-foreground">
                            連携した日時: {formatDateTime(connection.connectedAt)}
                        </p>
                    </div>
                    {connection.isInvalidated ? (
                        <Message tone="warn">
                            Google側で許可が取り消されたか、有効期限が切れました。連携し直すまで、このGmailを送信元にしているイベントではメールを送れません。
                        </Message>
                    ) : (
                        <Message tone="muted">
                            別のGmailに変えた場合は、このGmailを送信元にしているイベントで、送信元を設定し直してください。
                        </Message>
                    )}
                    <div className="flex flex-wrap items-center gap-3">
                        <a
                            href={CONNECT_URL}
                            className={cn(buttonVariants({
                                variant: connection.isInvalidated ? 'primary' : 'secondary',
                            }))}
                        >
                            {connection.isInvalidated ? 'Gmailを連携し直す' : '別のGmailに変える'}
                        </a>
                        <Button variant="danger" onClick={() => void handleDisconnect()} disabled={isBusy}>
                            {isBusy ? '解除中…' : '連携を解除'}
                        </Button>
                    </div>
                </>
            ) : (
                <a href={CONNECT_URL} className={cn(buttonVariants({ variant: 'secondary' }))}>Gmailを連携</a>
            )}
        </Card>
    );
}
