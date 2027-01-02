// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import 'server-only';

/**
 * AdSenseの設定（パブリッシャーIDが未設定の場合は `null`）
 *
 * ビルド時に値が埋め込まれるように、`process.env.NEXT_PUBLIC_*` を直接参照する必要がある。
 */
export const ADSENSE = process.env.NEXT_PUBLIC_ADSENSE_CLIENT_ID
    ? {
        /** `ca-pub-` から始まるID */
        clientId: process.env.NEXT_PUBLIC_ADSENSE_CLIENT_ID,
        /** 広告を表示する場所ごとの広告ユニットのID */
        slotIds: {
            top: process.env.NEXT_PUBLIC_ADSENSE_SLOT_TOP,
            event: process.env.NEXT_PUBLIC_ADSENSE_SLOT_EVENT,
        },
    }
    : null;

/** 広告を表示する場所 */
export type AdPlacement = keyof NonNullable<typeof ADSENSE>['slotIds'];
