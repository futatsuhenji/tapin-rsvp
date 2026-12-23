// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import Breadcrumbs from '@/components/breadcrumbs';
import LogoutButton from '@/components/logoutButton';
import { Page, PageHeader } from '@/components/page';

import ProfileEditor from './_components/editor';
import { listPasskeys } from './actions';
import GmailSettings from './_components/gmailSettings';
import { getMyGmailConnection } from './gmailActions';
import ThemeSettings from './_components/themeSettings';
import PasskeySettings from '@/components/passkeySettings';
import { users } from '@/db/schema';
import { getDatabase } from '@/lib/database';
import { getJwtFromCookieStore } from '@/utils/auth';
import { GMAIL_CONNECT_RESULT_PARAM, parseGmailConnectResult } from '@/utils/gmailConnectResult';
import { THEME_COOKIE, parseTheme } from '@/utils/theme';
import { eq } from 'drizzle-orm';
import { cookies } from 'next/headers';
import { forbidden, notFound } from 'next/navigation';


export default async function SettingsPage({ searchParams }: {
    searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
    async function updateProfile(name: string): Promise<void> {
        'use server';
        const jwt = await getJwtFromCookieStore();
        if (!jwt) forbidden();
        const database = await getDatabase();
        await database.update(users).set({ name }).where(eq(users.id, jwt.user.id));
    }
    const jwt = await getJwtFromCookieStore();
    if (!jwt) forbidden();
    const database = await getDatabase();
    const [user] = await database
        .select({ email: users.email, name: users.name })
        .from(users)
        .where(eq(users.id, jwt.user.id));
    if (!user) notFound();
    const passkeys = await listPasskeys();
    const gmail = await getMyGmailConnection();
    const { [GMAIL_CONNECT_RESULT_PARAM]: gmailResult } = await searchParams;
    const cookieStore = await cookies();
    const theme = parseTheme(cookieStore.get(THEME_COOKIE)?.value);
    return (
        <Page width="3xl" className="space-y-6">
            <Breadcrumbs items={[{ label: 'マイページ', href: '/mypage' }, { label: '設定' }]} />
            <PageHeader
                title="設定"
                actions={<LogoutButton />}
            />
            <ProfileEditor email={user.email} name={user.name} onProfileUpdate={updateProfile} />
            <PasskeySettings passkeys={passkeys} />
            {gmail.enabled && (
                <GmailSettings
                    connection={gmail.connection}
                    connectResult={parseGmailConnectResult(gmailResult)}
                />
            )}
            <ThemeSettings initialTheme={theme} />
        </Page>
    );
}
