// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import { Alert } from '@/components/ui/message';

/** メールの一斉送信中に、時間がかかる場合があることを伝える通知（Gmailからは毎分55通までしか送れない） */
export default function SendingNotice({ className }: { className?: string }) {
    return (
        <Alert tone="info" role="status" className={className}>
            メールを送信しています。人数が多いと数分かかることがあります。終わるまで、この画面を開いたままお待ちください。
        </Alert>
    );
}
