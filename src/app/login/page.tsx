// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import LoginForm from './_components/loginForm';
import { Page, PageHeader } from '@/components/page';

export default async function LoginPage({ searchParams }: {
    searchParams: Promise<{ redirectUrl?: string; redirect?: string }>;
}) {
    const { redirectUrl, redirect } = await searchParams;

    return (
        <Page width="md" className="space-y-6 sm:pt-14">
            <PageHeader
                title="ログイン"
                description="メールアドレスに届くリンクか確認コードでログインします。パスワードは要りません。"
            />
            <LoginForm redirectUrl={redirectUrl ?? redirect ?? '/mypage'} />
        </Page>
    );
}
