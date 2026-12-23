// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import { Alert, Message } from '@/components/ui/message';

/** 参加者からの返信の届き方についての説明 */
export default function ReceivingNotice({ canReceive }: { canReceive: boolean }) {
    if (!canReceive) {
        return (
            <Alert tone="warn">
                このサーバーでは、参加者からのメールを受信できません。参加者が返信すると、送信元のメールアドレスに届きます。
            </Alert>
        );
    }
    return (
        <Message tone="muted">
            参加者からの返信はここに表示され、管理者全員のメールにも転送されます。届くまで1分ほどかかります。
            管理者のメールアドレスは参加者に表示されません。
            メールの差出人は偽装できるため、重要な内容は別の方法でも確認してください。
        </Message>
    );
}
