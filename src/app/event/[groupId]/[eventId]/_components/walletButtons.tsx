// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import Image from 'next/image';

import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';


/** 受付用QRコードを追加できるウォレット */
export type AvailableWallets = {
    google: boolean;
    apple: boolean;
};


/**
 * 受付用QRコードをウォレットに追加するボタン。設定されているウォレットのボタンだけを表示する。
 *
 * リンク先はRoute Handlerなので、先読みされないよう `next/link` ではなく `<a>` を使う。
 */
export default function WalletButtons({ groupId, eventId, wallets }: {
    groupId: string;
    eventId: string;
    wallets: AvailableWallets;
}) {
    if (!wallets.google && !wallets.apple) return null;
    const basePath = `/api/events/${groupId}/${eventId}/wallet`;
    return (
        <div className="mt-5">
            <div className="flex flex-wrap items-center gap-4">
                {wallets.google && (
                    <a
                        href={`${basePath}/google`}
                        className={cn(
                            'rounded-full outline-none ring-offset-card',
                            'focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
                        )}
                    >
                        {/* Google公式のボタン画像。色・比率・文言を変えず、高さを48px以上にする
                            https://developers.google.com/wallet/generic/resources/brand-guidelines */}
                        <Image
                            src="/wallet/add-to-google-wallet-ja.svg"
                            alt="Google ウォレットに追加する"
                            width={201}
                            height={55}
                            unoptimized
                        />
                    </a>
                )}
                {/* Apple公式のバッジは、Apple Developer Programの会員だけに使用が許諾されているため、通常のボタンにする */}
                {wallets.apple && (
                    <a href={`${basePath}/apple`} className={cn(buttonVariants({ variant: 'secondary', size: 'lg' }))}>
                        Apple ウォレットに追加
                    </a>
                )}
            </div>
            <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
                追加した後に日時や場所が変わっても、ウォレットの表示は変わりません。
            </p>
        </div>
    );
}
