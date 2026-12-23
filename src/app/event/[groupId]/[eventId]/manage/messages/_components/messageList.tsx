// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import { Badge } from '@/components/ui/badge';
import { Alert, Message as Note } from '@/components/ui/message';
import { cn } from '@/lib/utils';
import { formatDateTime } from '@/utils/dateTime';
import { ATTACHMENT_NOTICE, SENDER_MISMATCH_WARNING } from '@/utils/directMailTemplates';

import type { Message } from '../actions';

/** 転送に関する補足（問題がなければ `null`） */
function getForwardingNote({ forwarding, failedForwards }: Message): string | null {
    if (forwarding === 'AUTOMATIC') return '自動で送信されたメール（不在通知など）のため、管理者には転送していません。';
    if (forwarding === 'LIMITED') return '短時間に多くのメッセージが届いたため、管理者には転送していません。';
    if (failedForwards > 0) return `${failedForwards}人の管理者に転送できませんでした。`;
    return null;
}

/** 参加者とのやり取りの一覧（新しい順） */
export default function MessageList({ messages, participantName }: {
    messages: ReadonlyArray<Message>;
    participantName: string;
}) {
    return (
        <ol className="space-y-4" aria-label="やり取り">
            {messages.map((message) => (
                <MessageItem key={message.id} message={message} participantName={participantName} />
            ))}
        </ol>
    );
}

function MessageItem({ message, participantName }: { message: Message; participantName: string }) {
    const forwardingNote = getForwardingNote(message);
    return (
        <li
            className={cn(
                'space-y-3 rounded-lg border p-4 sm:p-5',
                message.isReceived ? 'mr-4 bg-card sm:mr-12' : 'ml-4 bg-muted sm:ml-12',
            )}
        >
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-sm">
                <p className="flex min-w-0 flex-wrap items-center gap-2">
                    <span className="font-bold wrap-anywhere">
                        {message.isReceived ? participantName : (message.administratorName ?? '削除された管理者')}
                    </span>
                    <span className="text-muted-foreground">{message.isReceived ? 'から受信' : 'が送信'}</span>
                    {message.isUnread && <Badge tone="alert">未読</Badge>}
                    {message.forwarding === 'AUTOMATIC' && <Badge>自動送信</Badge>}
                </p>
                <time dateTime={message.createdAt} className="text-muted-foreground">
                    {formatDateTime(message.createdAt)}
                </time>
            </div>
            {message.isReceived && !message.isSenderMatched && (
                <Alert tone="warn">
                    {SENDER_MISMATCH_WARNING}
                    <span className="mt-1 block wrap-anywhere">差出人: {message.senderEmail ?? '不明'}</span>
                </Alert>
            )}
            <h2 className="font-bold wrap-anywhere">{message.title}</h2>
            <p className="text-sm leading-relaxed whitespace-pre-wrap wrap-anywhere">
                {message.content || '（本文なし）'}
            </p>
            {message.isTruncated && <Note tone="muted">長いメールのため、一部だけを表示しています。</Note>}
            {message.attachmentNames.length > 0 && (
                <Note tone="muted" className="wrap-anywhere">
                    添付ファイル: {message.attachmentNames.join('、')}
                    <span className="block">{ATTACHMENT_NOTICE}</span>
                </Note>
            )}
            {forwardingNote && <Note tone="warn">{forwardingNote}</Note>}
        </li>
    );
}
