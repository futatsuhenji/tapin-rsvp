// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import Advertisement from '@/components/advertisement';
import { Page } from '@/components/page';
import { ButtonLink } from '@/components/ui/button';

const STEPS: ReadonlyArray<{ title: string; description: string }> = [
    {
        title: '招待メールを送る',
        description: '参加者を1人ずつ、またはCSVファイルから登録します。本文には書式や画像、リンクも使えます。',
    },
    {
        title: '回答が自動で集まる',
        description: '出席・欠席・未回答の人数がひと目で分かります。未回答の人だけにリマインドも送れます。',
    },
    {
        title: '当日の受付に使う',
        description: '参加者のQRコードを読み取って受付します。会費の徴収状況も、同じ画面で記録できます。',
    },
];

export default function TopPage() {
    return (
        <Page width="5xl">
            <section className="grid items-center gap-10 py-8 md:grid-cols-[1.1fr_1fr] md:gap-14 md:py-16">
                <div>
                    <h1 className="text-4xl leading-tight font-bold sm:text-5xl sm:leading-tight">
                        出欠の返事は、メールのボタンを押すだけ。
                    </h1>
                    <p className="mt-5 max-w-prose leading-loose">
                        Tap&apos;n出欠は、イベントの招待から出欠の集計、当日の受付までを行うWebサービスです。
                        参加者の会員登録やパスワードは要りません。
                    </p>
                    <ButtonLink href="/login" variant="primary" size="lg" className="mt-7">
                        メールアドレスではじめる
                    </ButtonLink>
                </div>
                <MailExample />
            </section>

            <section className="border-t pt-10">
                <h2 className="text-2xl font-bold">招待から当日まで</h2>
                <ol className="mt-6 grid gap-8 md:grid-cols-3">
                    {STEPS.map((step, index) => (
                        <li key={step.title}>
                            <h3 className="text-lg font-bold">
                                <span className="mr-2 text-primary">{index + 1}</span>
                                {step.title}
                            </h3>
                            <p className="mt-2 leading-relaxed text-muted-foreground">{step.description}</p>
                        </li>
                    ))}
                </ol>
            </section>

            <Advertisement placement="top" />
        </Page>
    );
}

/** 参加者に届く招待メールの例 */
function MailExample() {
    return (
        <figure>
            <div aria-hidden="true" className="rounded-lg border bg-card">
                <p className="border-b px-5 py-3 text-sm font-bold">新入生歓迎会のご案内</p>
                <div className="px-5 py-5 text-sm leading-relaxed">
                    <p>新入生歓迎会を開きます。出欠をお知らせください。</p>
                    <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
                        <dt className="text-muted-foreground">日時</dt>
                        <dd>4月18日（土）18:00</dd>
                        <dt className="text-muted-foreground">場所</dt>
                        <dd>学生会館 2階ホール</dd>
                    </dl>
                    <div className="mt-5 grid grid-cols-2 gap-3 text-center text-base font-bold">
                        <span className="rounded-md bg-primary py-3 text-primary-foreground">出席</span>
                        <span className="rounded-md border border-input py-3">欠席</span>
                    </div>
                </div>
            </div>
            <figcaption className="mt-2 text-xs text-muted-foreground">参加者に届く招待メールの例</figcaption>
        </figure>
    );
}
