// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import { notFound } from 'next/navigation';

import Breadcrumbs from '@/components/breadcrumbs';
import { Page, PageHeader } from '@/components/page';
import { Card } from '@/components/ui/card';
import { packages } from '@/generated/licenses.mjs';

import { formatLicenseName } from '../../licenseName';

const PACKAGES = new Map(packages.map((item) => [`${item.name}@${item.version}`, item]));

export default async function PackageLicensePage({ params }: {
    /** `名前@バージョン`（名前に `/` を含むことがある） */
    params: Promise<{ package: string[] }>;
}) {
    const { package: segments } = await params;
    const item = PACKAGES.get(decodePackageId(segments));
    if (!item) notFound();

    const { name, version, license, licenseText, noticeText, additionalText } = item;
    return (
        <Page width="3xl" className="space-y-6">
            <Breadcrumbs items={[{ label: 'クレジット', href: '/credits' }, { label: name }]} />
            <PageHeader
                title={name}
                description={(
                    <>
                        <p>バージョン {version} / {formatLicenseName(license)}</p>
                        <p>
                            <a
                                href={`https://www.npmjs.com/package/${name}/v/${version}`}
                                target="_blank"
                                rel="noreferrer"
                                className="text-primary underline underline-offset-4"
                            >
                                npmで見る
                            </a>
                        </p>
                    </>
                )}
            />
            <Card as="section">
                {additionalText && <p className="mb-4 text-sm">{additionalText}</p>}
                {licenseText ? <LicenseText>{licenseText}</LicenseText> : (
                    <p className="text-sm">このパッケージには、ライセンスの全文が含まれていません。</p>
                )}
            </Card>
            {noticeText && (
                <Card as="section">
                    <h2 className="mb-4 text-lg font-bold">NOTICE</h2>
                    <LicenseText>{noticeText}</LicenseText>
                </Card>
            )}
        </Page>
    );
}

function LicenseText({ children }: { children: string }) {
    return <pre className="font-sans text-sm leading-relaxed whitespace-pre-wrap wrap-anywhere">{children}</pre>;
}

/** URLのパスをパッケージのIDに戻す（不正な形式なら、一致するパッケージのない空文字列を返す） */
function decodePackageId(segments: string[]): string {
    try {
        return decodeURIComponent(segments.join('/'));
    } catch {
        return '';
    }
}
