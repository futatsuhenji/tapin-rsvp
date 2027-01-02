// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import { AD_STYLE, AdFrame } from '@/components/adFrame';
import AdUnit from '@/components/adUnit';
import { ADSENSE } from '@/utils/adsense';

import type { AdPlacement } from '@/utils/adsense';

/**
 * AdSenseの広告枠（IDが未設定の場合は何も表示しない。開発環境では常に仮の枠を表示する）
 *
 * 誤クリックを防ぐため、ページの最下部など、ボタンや入力欄から離れた場所に置く。
 * ログイン・完了・エラーなど、本文のないページに置くとAdSenseのポリシー違反になる。
 */
export default function Advertisement({ placement }: { placement: AdPlacement }) {
    // 開発中の表示やクリックが無効なトラフィックとみなされないように、AdSenseには接続しない
    if (process.env.NODE_ENV === 'development') {
        return (
            <AdFrame>
                <div style={AD_STYLE} className="border border-dashed border-input bg-muted" />
            </AdFrame>
        );
    }

    const slotId = ADSENSE?.slotIds[placement];
    if (!ADSENSE || !slotId) return null;
    return <AdUnit clientId={ADSENSE.clientId} slotId={slotId} />;
}
