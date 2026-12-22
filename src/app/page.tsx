// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import { Page } from '@/components/page';
import { ButtonLink } from '@/components/ui/button';
import { Card } from '@/components/ui/card';

const FEATURES: ReadonlyArray<{ title: string; description: string; tags: string[] }> = [
    {
        title: 'グループ作成と管理',
        description: 'グループを作成し、管理者を設定できます。イベント作成の前提となる単位です。',
        tags: ['管理ダッシュボード'],
    },
    {
        title: 'イベント作成と出欠収集',
        description: 'イベントを作成し、出欠回答の収集・更新ができます。管理者は管理画面からステータスを確認・編集できます。',
        tags: ['出欠回答ページ', '管理ダッシュボード'],
    },
    {
        title: 'メール招待・リマインド',
        description: 'メールリンクで参加者に招待を送れます。リッチな本文編集で案内文を整形できます。',
        tags: ['メールリンク招待', 'リッチメールエディタ'],
    },
    {
        title: 'パスワードレスログイン',
        description: 'メールアドレスに送る5分有効のリンクでログイン。パスワード管理不要で安全に利用できます。',
        tags: ['マジックリンク'],
    },
];

export default function TopPage() {
    return (
        <Page width="5xl" className="space-y-10">
            <Card as="section" className="space-y-3 p-8">
                <p className="text-sm font-semibold text-blue-600">Tap&apos;n出欠</p>
                <h1 className="text-3xl font-semibold text-gray-900">出欠管理をシンプルに。</h1>
                <p className="text-sm text-gray-600">
                    グループ作成、イベント出欠収集、メール招待をワンストップで。パスワードレスのメールリンクで安全にログインできます。
                </p>
                <ButtonLink href="/login" variant="primary">ログイン</ButtonLink>
            </Card>

            <section className="space-y-4">
                <div className="space-y-1">
                    <h2 className="text-xl font-semibold text-gray-900">できること</h2>
                    <p className="text-sm text-gray-600">実装済みの主要機能をご紹介します。</p>
                </div>
                <div className="grid gap-4 md:grid-cols-2">
                    {FEATURES.map((feature) => (
                        <Card key={feature.title} className="p-5">
                            <h3 className="text-base font-semibold text-gray-900">{feature.title}</h3>
                            <p className="mt-2 text-sm text-gray-700">{feature.description}</p>
                            <div className="mt-3 flex flex-wrap gap-2 text-xs text-blue-700">
                                {feature.tags.map((tag) => (
                                    <span key={tag} className="rounded-full bg-blue-50 px-3 py-1">{tag}</span>
                                ))}
                            </div>
                        </Card>
                    ))}
                </div>
            </section>

            <Card as="section" className="space-y-3">
                <h3 className="text-lg font-semibold text-gray-900">はじめる手順</h3>
                <ol className="list-decimal list-inside space-y-2 text-sm text-gray-700">
                    <li>ログインページからメールリンクを送信し、届いたリンクでサインイン。</li>
                    <li>グループを作成し、管理者を設定。</li>
                    <li>イベントを作成して招待メールを作成・送信し、回答を確認</li>
                </ol>
            </Card>
        </Page>
    );
}
