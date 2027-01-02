// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import type { CSSProperties, ReactNode } from 'react';

/** 広告の大きさ（AdSenseは外部スタイルシートによるサイズの指定に対応していないため、style属性で指定する） */
export const AD_STYLE: CSSProperties = {
    display: 'block',
    width: '100%',
    maxWidth: 728,
    // 読み込み時に表示がずれないように、高さを固定する
    height: 100,
    margin: '0 auto',
    textAlign: 'center',
};

/** 広告であることを示すラベルと、前の内容との余白を含む枠（広告がない場合は枠ごと隠す） */
export function AdFrame({ children }: { children: ReactNode }) {
    return (
        <aside aria-label="広告" className="mt-16 border-t pt-6 has-data-[ad-status=unfilled]:hidden">
            <p className="mb-2 text-center text-xs text-muted-foreground">広告</p>
            {children}
        </aside>
    );
}
