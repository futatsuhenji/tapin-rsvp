// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useEffect } from 'react';

import { PageError } from '@/components/page';

export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
    useEffect(() => {
        console.error(error);
    }, [error]);

    return <PageError onRetry={retry}>ページを表示できませんでした。</PageError>;
}
