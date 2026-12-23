// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import Link from 'next/link';

import NewMessageForm from './_components/newMessageForm';
import ReceivingNotice from './_components/receivingNotice';
import { getMessageOverview } from './actions';
import { Page, PageHeader } from '@/components/page';
import RefreshButton from '@/components/refreshButton';
import { Badge } from '@/components/ui/badge';
import { Card, CardHeader, EmptyState, LinkList, LinkListItem } from '@/components/ui/card';
import { formatDateTime } from '@/utils/dateTime';

export default async function MessagesPage({ params }: { params: Promise<{ groupId: string; eventId: string }> }) {
    const { groupId, eventId } = await params;
    const { canReceive, conversations, participants } = await getMessageOverview(groupId, eventId);
    const basePath = `/event/${groupId}/${eventId}/manage`;

    return (
        <Page width="4xl" className="space-y-6">
            <PageHeader
                title="メッセージ"
                description={(
                    <p>
                        参加者と1人ずつやり取りします。まとめて送る場合は
                        <Link href={`${basePath}/mailsend`} className="text-primary underline underline-offset-4">
                            お知らせメール
                        </Link>
                        を使ってください。
                    </p>
                )}
                actions={<RefreshButton size="sm">最新の状態に更新</RefreshButton>}
            />
            <ReceivingNotice canReceive={canReceive} />

            {participants.length > 0 && (
                <Card as="section">
                    <CardHeader title="新しいメッセージ" />
                    <NewMessageForm basePath={`${basePath}/messages`} participants={participants} />
                </Card>
            )}

            <section aria-label="やり取りの一覧">
                {conversations.length === 0 && (
                    <EmptyState title="まだやり取りがありません">
                        {canReceive && '参加者がイベントのメールに返信すると、ここに表示されます。'}
                    </EmptyState>
                )}
                {conversations.length > 0 && (
                    <LinkList>
                        {conversations.map(({ user, unread, latest }) => (
                            <LinkListItem
                                key={user.id}
                                href={`${basePath}/messages/${user.id}`}
                                title={user.name}
                                description={latest.excerpt}
                                actions={(
                                    <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                                        {latest.isReceived && !latest.isSenderMatched && (
                                            <Badge tone="amber">差出人に注意</Badge>
                                        )}
                                        {unread > 0 && <Badge tone="alert">未読 {unread}</Badge>}
                                        <time dateTime={latest.createdAt}>{formatDateTime(latest.createdAt)}</time>
                                    </div>
                                )}
                            >
                                <p className="mt-1 text-sm font-bold wrap-anywhere">
                                    <span className="mr-2 font-normal text-muted-foreground">
                                        {latest.isReceived ? '受信' : '送信'}
                                    </span>
                                    {latest.title}
                                </p>
                            </LinkListItem>
                        ))}
                    </LinkList>
                )}
            </section>
        </Page>
    );
}
