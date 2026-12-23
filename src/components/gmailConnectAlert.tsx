// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import { Alert } from '@/components/ui/message';
import { GMAIL_CONNECT_MESSAGES } from '@/utils/gmailConnectResult';

import type { GmailConnectResult } from '@/utils/gmailConnectResult';

function getTone(result: GmailConnectResult): 'success' | 'info' | 'error' {
    if (result === 'connected') return 'success';
    return result === 'cancelled' ? 'info' : 'error';
}

/** Googleの画面から戻ったときに表示する、Gmail連携の結果 */
export default function GmailConnectAlert({ result, children }: {
    result: GmailConnectResult;
    /** 結果に続けて表示する案内 */
    children?: React.ReactNode;
}) {
    return <Alert tone={getTone(result)} role="status">{GMAIL_CONNECT_MESSAGES[result]}{children}</Alert>;
}
