// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import { Page, PageHeader } from '@/components/page';
import { ButtonLink } from '@/components/ui/button';

// Next.jsの既定のページは独自の配色を持ち、設定した配色に従わないため用意する
export default function Forbidden() {
    return (
        <Page width="xl" className="space-y-6 sm:pt-14">
            <PageHeader title="このページを表示する権限がありません" description="閲覧できるアカウントでログインしているか確認してください。" />
            <ButtonLink href="/mypage">マイページへ</ButtonLink>
        </Page>
    );
}
