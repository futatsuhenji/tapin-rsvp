// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-FileCopyrightText: 2026 iise2xqyz <iise2xqyz@gmail.com>
// SPDX-License-Identifier: AGPL-3.0-only

import InvitationEditor from './_components/invitationEditor';
import { getInvitation, getSmtpSetting, getVisitorListSharing } from './actions';
import { getGmailSetting } from './gmailActions';
import { getMyGmailConnection } from '@/app/settings/gmailActions';
import { requireEventManager } from '@/utils/action';
import { GMAIL_CONNECT_RESULT_PARAM, parseGmailConnectResult } from '@/utils/gmailConnectResult';

export default async function EventInvitationPage({ params, searchParams }: {
    params: Promise<{ groupId: string; eventId: string }>;
    searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
    const { groupId, eventId } = await params;
    const { id: userId } = await requireEventManager(groupId, eventId);
    const [invitation, smtp, gmail, myGmail, visitorListSharing] = await Promise.all([
        getInvitation(groupId, eventId),
        getSmtpSetting(groupId, eventId),
        getGmailSetting(groupId, eventId),
        getMyGmailConnection(),
        getVisitorListSharing(groupId, eventId),
    ]);
    const { [GMAIL_CONNECT_RESULT_PARAM]: connectResult } = await searchParams;

    return (
        <InvitationEditor
            groupId={groupId}
            eventId={eventId}
            invitation={invitation}
            senderSetting={{
                smtp,
                gmail,
                myGmail,
                userId,
                connectResult: parseGmailConnectResult(connectResult),
            }}
            visitorListSharing={visitorListSharing}
        />
    );
}
