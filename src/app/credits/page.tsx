// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import Link from 'next/link';

import { Page, PageHeader } from '@/components/page';
import { Card, CardHeader } from '@/components/ui/card';
import { packages } from '@/generated/licenses.mjs';
import { cn } from '@/lib/utils';
import { CONTRIBUTORS, PROJECT_LICENSE, SOURCE_CODE_URL } from '@/utils/projectInfo';

import { formatLicenseName } from './licenseName';

const LINK_CLASS = 'text-primary underline underline-offset-4 wrap-anywhere';

export default function CreditsPage() {
    return (
        <Page width="3xl" className="space-y-6">
            <PageHeader title="クレジット" />

            <Card as="section">
                <CardHeader title="開発者" />
                <ul className="mt-3 space-y-2">
                    {CONTRIBUTORS.map(({ name, url }) => (
                        <li key={name}>
                            <a href={url} target="_blank" rel="noreferrer" className={LINK_CLASS}>{name}</a>
                        </li>
                    ))}
                </ul>
            </Card>

            <Card as="section">
                <CardHeader title="ソースコードとライセンス" />
                <p className="mt-3 text-sm leading-relaxed">
                    Tap&apos;n出欠は、
                    <a
                        href="https://www.gnu.org/licenses/agpl-3.0.html"
                        target="_blank"
                        rel="noreferrer"
                        className={LINK_CLASS}
                    >
                        GNU Affero General Public License v3.0
                    </a>
                    （{PROJECT_LICENSE}）で公開しています。
                </p>
                <p className="mt-3 text-sm">
                    <a href={SOURCE_CODE_URL} target="_blank" rel="noreferrer" className={LINK_CLASS}>
                        {SOURCE_CODE_URL}
                    </a>
                </p>
            </Card>

            <Card as="section">
                <CardHeader
                    title="使用しているOSS"
                    description={`${packages.length}件のパッケージを使用しています。`}
                />
                <ul className="mt-4 grid border-t sm:grid-cols-2 sm:gap-x-6">
                    {packages.map(({ name, version, license }) => (
                        <li key={`${name}@${version}`} className="min-w-0 border-b py-2.5">
                            {/* 件数が多いため、先読みしない */}
                            <Link
                                href={`/credits/licenses/${name}@${version}`}
                                prefetch={false}
                                className={cn(LINK_CLASS, 'font-bold')}
                            >
                                {name}
                            </Link>
                            <p className="mt-0.5 text-xs text-muted-foreground wrap-anywhere">
                                {version} / {formatLicenseName(license)}
                            </p>
                        </li>
                    ))}
                </ul>
            </Card>
        </Page>
    );
}
