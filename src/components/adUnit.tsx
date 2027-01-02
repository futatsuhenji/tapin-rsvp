// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import Script from 'next/script';
import { useEffect, useRef, useState } from 'react';

import { AD_STYLE, AdFrame } from '@/components/adFrame';

declare global {
    // AdSenseのスクリプトが参照する、広告の要求の一覧
    var adsbygoogle: unknown[] | undefined;
}

const SCRIPT_URL = 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js';

/** AdSenseの広告ユニット（広告がない場合や、読み込めない場合は枠ごと隠す） */
export default function AdUnit({ clientId, slotId }: { clientId: string; slotId: string }) {
    const isRequested = useRef(false);
    const [isBlocked, setIsBlocked] = useState(false);

    useEffect(() => {
        // 1つの枠に対して2回要求するとエラーになる
        if (isRequested.current) return;
        isRequested.current = true;
        try {
            globalThis.adsbygoogle ??= [];
            globalThis.adsbygoogle.push({});
        } catch (e) {
            console.error('Failed to request an advertisement', e);
        }
    }, []);

    if (isBlocked) return null;
    return (
        <AdFrame>
            <ins
                className="adsbygoogle"
                style={AD_STYLE}
                data-ad-client={clientId}
                data-ad-slot={slotId}
            />
            <Script
                src={`${SCRIPT_URL}?client=${encodeURIComponent(clientId)}`}
                strategy="lazyOnload"
                crossOrigin="anonymous"
                onError={() => setIsBlocked(true)}
            />
        </AdFrame>
    );
}
