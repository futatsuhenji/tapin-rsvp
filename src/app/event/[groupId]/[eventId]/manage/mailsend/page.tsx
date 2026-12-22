import MailSendForm from './_components/mailSendForm';
import { Page, PageHeader } from '@/components/page';
import { requireEventManager } from '@/utils/action';

export default async function MailSendManagePage({ params }: { params: Promise<{ groupId: string; eventId: string }> }) {
    const { groupId, eventId } = await params;
    await requireEventManager(groupId, eventId);

    return (
        <Page width="3xl" className="space-y-6">
            <PageHeader title="お知らせメール" description="参加者に、案内やお礼などのメールを送ります。" />
            <MailSendForm groupId={groupId} eventId={eventId} />
        </Page>
    );
}
