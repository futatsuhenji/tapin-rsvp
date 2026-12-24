// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import type { Metadata, Viewport } from 'next';
import { BIZ_UDPGothic } from 'next/font/google';
import { cookies } from 'next/headers';

import DialogProvider from '@/components/dialogProvider';
import SiteFooter from '@/components/siteFooter';
import SiteHeader from '@/components/siteHeader';
import { THEME_COOKIE, parseTheme } from '@/utils/theme';

import type { Theme } from '@/utils/theme';

import './globals.css';

const bodyFont = BIZ_UDPGothic({
    variable: '--font-body',
    weight: ['400', '700'],
    subsets: ['latin'],
});

export const metadata: Metadata = {
    title: 'Tap\'n出欠',
    description: 'イベントの出欠管理を楽々に。Web上のエディタで招待メールを作成・送信。参加者はメール内のボタンをワンクリックするだけ！ 出欠の集計も一瞬。当日の受付や会費徴収までサポート！',
    // ダークモードに対応済みのため、拡張機能（Dark Reader）による色の変換を無効にする
    other: { 'darkreader-lock': 'true' },
};

/** ブラウザのツールバーの色（ヘッダーの背景と同じ色） */
const THEME_COLORS = { light: '#ffffff', dark: '#172022' } as const;

async function getTheme(): Promise<Theme> {
    const cookieStore = await cookies();
    return parseTheme(cookieStore.get(THEME_COOKIE)?.value);
}

export async function generateViewport(): Promise<Viewport> {
    const theme = await getTheme();
    // CSSの読み込み前に背景が白く光らないよう、metaタグでも配色を宣言する
    if (theme !== 'system') {
        return { colorScheme: theme === 'light' ? 'only light' : 'dark', themeColor: THEME_COLORS[theme] };
    }
    return {
        colorScheme: 'light dark',
        themeColor: [
            { media: '(prefers-color-scheme: light)', color: THEME_COLORS.light },
            { media: '(prefers-color-scheme: dark)', color: THEME_COLORS.dark },
        ],
    };
}

export default async function RootLayout({
    children,
}: Readonly<{
    children: React.ReactNode;
}>) {
    const theme = await getTheme();
    return (
        <html lang="ja" className={bodyFont.variable} data-theme={theme === 'system' ? undefined : theme}>
            <body className="flex min-h-dvh flex-col font-sans antialiased">
                <DialogProvider>
                    <SiteHeader />
                    {/* 内容が少ないページでも、フッターを画面の下端に置く */}
                    <div className="flex-1">{children}</div>
                    <SiteFooter />
                </DialogProvider>
            </body>
        </html>
    );
}
