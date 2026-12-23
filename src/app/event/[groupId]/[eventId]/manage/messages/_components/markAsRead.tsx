// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useEffect } from 'react';

import { markMessagesAsRead } from '../actions';

/** 画面を開いたときに、表示したメッセージを既読にする（先読みでは既読にしない） */
export default function MarkAsRead({ groupId, eventId, messageIds }: {
    groupId: string;
    eventId: string;
    messageIds: string[];
}) {
    const key = messageIds.join(',');
    useEffect(() => {
        if (!key) return;
        markMessagesAsRead(groupId, eventId, key.split(',')).catch((e: unknown) => {
            console.error('Failed to mark messages as read', e);
        });
    }, [groupId, eventId, key]);
    return null;
}
