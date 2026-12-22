// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-FileCopyrightText: 2026 iise2xqyz <iise2xqyz@gmail.com>
// SPDX-License-Identifier: AGPL-3.0-only

import InvitationEditor from './_components/invitationEditor';
import { getInvitation, getSmtpSetting, getVisitorListSharing } from './actions';

export default async function EventInvitationPage({ params }: { params: Promise<{ groupId: string; eventId: string }> }) {
    const { groupId, eventId } = await params;
    const [invitation, smtpSetting, visitorListSharing] = await Promise.all([
        getInvitation(groupId, eventId),
        getSmtpSetting(groupId, eventId),
        getVisitorListSharing(groupId, eventId),
    ]);

    return (
        <InvitationEditor
            groupId={groupId}
            eventId={eventId}
            invitation={invitation}
            initialSmtpSetting={smtpSetting}
            visitorListSharing={visitorListSharing}
        />
    );
}
