import Link from 'next/link';

import MailSendForm from './_components/mailSendForm';
import { Page, PageHeader } from '@/components/page';
import { requireEventManager } from '@/utils/action';

export default async function MailSendManagePage({ params }: { params: Promise<{ groupId: string; eventId: string }> }) {
    const { groupId, eventId } = await params;
    await requireEventManager(groupId, eventId);

    return (
        <Page width="3xl" className="space-y-6">
            <PageHeader
                title="お知らせメール"
                description={(
                    <p>
                        参加者にまとめて送るメールです。1人ずつのやり取りには
                        <Link
                            href={`/event/${groupId}/${eventId}/manage/messages`}
                            className="text-primary underline underline-offset-4"
                        >
                            メッセージ
                        </Link>
                        を使ってください。
                    </p>
                )}
            />
            <MailSendForm groupId={groupId} eventId={eventId} />
        </Page>
    );
}
