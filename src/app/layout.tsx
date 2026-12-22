// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import type { Metadata } from 'next';
import { BIZ_UDPGothic } from 'next/font/google';

import SiteHeader from '@/components/siteHeader';

import './globals.css';

const bodyFont = BIZ_UDPGothic({
    variable: '--font-body',
    weight: ['400', '700'],
    subsets: ['latin'],
});

export const metadata: Metadata = {
    title: 'Tap\'n出欠',
    description: 'イベントの出欠管理を楽々に。Web上のエディタで招待メールを作成・送信。参加者はメール内のボタンをワンクリックするだけ！ 出欠の集計も一瞬。当日の受付や会費徴収までサポート！',
};

export default function RootLayout({
    children,
}: Readonly<{
    children: React.ReactNode;
}>) {
    return (
        <html lang="ja" className={bodyFont.variable}>
            <body className="font-sans antialiased">
                <SiteHeader />
                {children}
            </body>
        </html>
    );
}
