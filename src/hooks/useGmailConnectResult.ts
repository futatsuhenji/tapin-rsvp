// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import { useEffect, useState } from 'react';

import { useRouter } from 'next/navigation';

import { GMAIL_CONNECT_RESULT_PARAM } from '@/utils/gmailConnectResult';

import type { GmailConnectResult } from '@/utils/gmailConnectResult';


/**
 * Googleの画面から戻ったときの、Gmail連携の結果を扱う。
 *
 * 再読み込みで同じ結果を何度も表示しないよう、URLから結果のパラメーターを取り除く。
 *
 * @param initialResult - URLから読み取った結果
 * @returns 表示する結果と、結果の表示を消す関数
 */
export function useGmailConnectResult(
    initialResult: GmailConnectResult | null,
): [result: GmailConnectResult | null, dismiss: () => void] {
    const router = useRouter();
    const [result, setResult] = useState(initialResult);

    useEffect(() => {
        const url = new URL(globalThis.location.href);
        if (!url.searchParams.has(GMAIL_CONNECT_RESULT_PARAM)) return;
        url.searchParams.delete(GMAIL_CONNECT_RESULT_PARAM);
        router.replace(`${url.pathname}${url.search}${url.hash}`, { scroll: false });
    }, [router]);

    return [result, () => setResult(null)];
}
