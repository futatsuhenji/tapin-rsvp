// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import { notFound } from 'next/navigation';

import MarkAsRead from '../_components/markAsRead';
import MessageForm from '../_components/messageForm';
import MessageList from '../_components/messageList';
import ReceivingNotice from '../_components/receivingNotice';
import { getMessageThread } from '../actions';
import { Page, PageHeader } from '@/components/page';
import RefreshButton from '@/components/refreshButton';
import { ButtonLink } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { Alert } from '@/components/ui/message';

export default async function MessageThreadPage({ params, searchParams }: {
    params: Promise<{ groupId: string; eventId: string; userId: string }>;
    searchParams: Promise<{ page?: string | string[] }>;
}) {
    const { groupId, eventId, userId } = await params;
    const { page: pageParameter } = await searchParams;
    const requestedPage = Number(pageParameter ?? 1);
    const page = Number.isInteger(requestedPage) && requestedPage >= 1 && requestedPage <= 10_000 ? requestedPage : 1;
    const thread = await getMessageThread(groupId, eventId, userId, page);
    if (!thread) notFound();
    const { canReceive, participant, messages, replyTitle, hasOlder } = thread;
    const listPath = `/event/${groupId}/${eventId}/manage/messages`;
    const unreadIds = messages.filter(({ isUnread }) => isUnread).map(({ id }) => id);

    return (
        <Page width="3xl" className="space-y-6">
            <PageHeader
                title={`${participant.name} さんとのメッセージ`}
                description={<p className="wrap-anywhere">{participant.email}</p>}
                actions={(
                    <>
                        <ButtonLink href={listPath} size="sm">一覧に戻る</ButtonLink>
                        <RefreshButton size="sm">最新の状態に更新</RefreshButton>
                    </>
                )}
            />
            {participant.isRemoved && <Alert tone="warn">この人は、参加者から削除されています。</Alert>}
            <ReceivingNotice canReceive={canReceive} />

            <Card as="section">
                <CardHeader title={replyTitle ? '返信' : 'メッセージを書く'} />
                {/* 新しいメッセージが届いて件名の初期値が変わっても、入力中の内容は残す */}
                <MessageForm
                    groupId={groupId}
                    eventId={eventId}
                    userId={participant.id}
                    userName={participant.name}
                    initialTitle={replyTitle}
                />
            </Card>

            <MarkAsRead groupId={groupId} eventId={eventId} messageIds={unreadIds} />
            <MessageList messages={messages} participantName={participant.name} />

            {(page > 1 || hasOlder) && (
                <nav aria-label="ページの切り替え" className="flex justify-between gap-3">
                    {page > 1
                        ? (
                            <ButtonLink href={`${listPath}/${participant.id}?page=${page - 1}`} size="sm">
                                新しいメッセージ
                            </ButtonLink>
                        )
                        : <span />}
                    {hasOlder && (
                        <ButtonLink href={`${listPath}/${participant.id}?page=${page + 1}`} size="sm">
                            古いメッセージ
                        </ButtonLink>
                    )}
                </nav>
            )}
        </Page>
    );
}
