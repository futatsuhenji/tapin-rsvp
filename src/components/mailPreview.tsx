// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useEffect, useRef, useState } from 'react';

/** メールのHTML文書を、アプリのスタイルの影響を受けずに表示する（リンクは開けない） */
export default function MailPreview({ html }: { html: string }) {
    const frameReference = useRef<HTMLIFrameElement>(null);
    const [height, setHeight] = useState(320);

    const fitHeight = () => {
        const body = frameReference.current?.contentDocument?.body;
        if (body) setHeight(body.offsetHeight);
    };

    // 幅が変わると折り返しによって高さも変わる
    useEffect(() => {
        if (!frameReference.current) return;
        const observer = new ResizeObserver(fitHeight);
        observer.observe(frameReference.current);
        return () => observer.disconnect();
    }, []);

    return (
        <iframe
            ref={frameReference}
            title="メールのプレビュー"
            srcDoc={html}
            // 高さの取得のみを許可し、スクリプトの実行やリンクによる画面遷移は許可しない
            sandbox="allow-same-origin"
            onLoad={fitHeight}
            className="block w-full"
            style={{ height }}
        />
    );
}
