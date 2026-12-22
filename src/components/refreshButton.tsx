// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useRouter } from 'next/navigation';
import { useTransition } from 'react';

import { Button } from '@/components/ui/button';

/** サーバーで描画した内容を最新の状態に更新するボタン（更新中も、表示中の内容は残る） */
export default function RefreshButton({ children, disabled, ...properties }: Omit<
    React.ComponentProps<typeof Button>,
    'onClick' | 'variant'
>) {
    const router = useRouter();
    const [isPending, startTransition] = useTransition();

    return (
        <Button
            variant="ghost"
            onClick={() => startTransition(() => router.refresh())}
            disabled={disabled || isPending}
            {...properties}
        >
            {isPending ? '更新中…' : children}
        </Button>
    );
}
