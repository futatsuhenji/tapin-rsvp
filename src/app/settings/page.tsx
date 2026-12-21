// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import Link from 'next/link';

import LogoutButton from '@/components/logoutButton';

import ProfileEditor from './_components/editor';
import PasskeySettings from '@/components/passkeySettings';
import { getPrismaClient } from '@/lib/prisma';
import { getJwtFromCookieStore } from '@/utils/auth';
import { forbidden } from 'next/navigation';


export default async function SettingsPage() {
    async function updateProfile(name: string): Promise<void> {
        'use server';
        const jwt = await getJwtFromCookieStore();
        if (!jwt) forbidden();
        const prisma = await getPrismaClient();
        await prisma.user.update({ data: { name }, where: { id: jwt.user.id } });
    }
    const jwt = await getJwtFromCookieStore();
    if (!jwt) forbidden();
    const prisma = await getPrismaClient();
    const user = await prisma.user.findUniqueOrThrow({ select: { email: true, name: true }, where: { id: jwt.user.id } });
    return (
        <div className="min-h-screen bg-gray-50">
            <div className="mx-auto max-w-3xl px-4 py-10 space-y-6">
                <header className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                    <div>
                        <p className="text-sm text-gray-500">設定</p>
                        <h1 className="text-3xl font-semibold text-gray-900">アカウント情報</h1>
                        <p className="text-sm text-gray-600">ログイン中のアカウント名を変更できます。</p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                        <LogoutButton />
                        <Link
                            href="/mypage"
                            className={[
                                'inline-flex items-center justify-center rounded-md border border-gray-200',
                                'bg-white px-4 py-2',
                                'text-sm font-semibold text-gray-700 shadow-sm hover:border-gray-300',
                            ].join(' ')}
                        >
                            マイページに戻る
                        </Link>
                    </div>
                </header>
                <ProfileEditor email={user.email} name={user.name} onProfileUpdate={updateProfile} />
                <PasskeySettings />
            </div>
        </div>
    );
}
