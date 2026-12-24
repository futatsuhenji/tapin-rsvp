// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import { notFound } from 'next/navigation';

import { Page, PageHeader } from '@/components/page';
import { Card, Fact, Facts } from '@/components/ui/card';
import { OPERATOR } from '@/utils/operatorInfo';

const LINK_CLASS = 'text-primary underline underline-offset-4';

export default function OperatorPage() {
    if (!OPERATOR) notFound();

    const { name, address, email, url, note } = OPERATOR;
    return (
        <Page width="3xl" className="space-y-6">
            <PageHeader title="運営者情報" />

            <Card>
                <Facts>
                    <Fact label="運営者" value={name} />
                    {address && <Fact label="所在地" value={address} />}
                    {email && (
                        <Fact
                            label="メールアドレス"
                            value={<a href={`mailto:${email}`} className={LINK_CLASS}>{email}</a>}
                        />
                    )}
                    {url && (
                        <Fact
                            label="Webサイト"
                            value={<a href={url} target="_blank" rel="noreferrer" className={LINK_CLASS}>{url}</a>}
                        />
                    )}
                </Facts>
            </Card>

            {note && (
                <Card>
                    <p className="text-sm leading-relaxed whitespace-pre-line wrap-anywhere">{note}</p>
                </Card>
            )}
        </Page>
    );
}
