// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useState } from 'react';

import { logout } from '@/app/logout/actions';
import { useDialogs } from '@/components/dialogProvider';
import { Button } from '@/components/ui/button';


export default function LogoutButton() {
    const { alert } = useDialogs();
    const [isLoggingOut, setIsLoggingOut] = useState(false);

    const handleLogout = async () => {
        setIsLoggingOut(true);
        try {
            await logout();
            // クライアント側に残る状態も破棄するため、画面遷移ではなく再読み込みでログインページへ移動する
            globalThis.location.assign('/login');
        } catch (e) {
            console.error(e);
            setIsLoggingOut(false);
            await alert({ title: 'ログアウトに失敗しました', message: '時間をおいて再度お試しください。' });
        }
    };

    return (
        <Button variant="secondary" onClick={() => void handleLogout()} disabled={isLoggingOut}>
            {isLoggingOut ? 'ログアウト中…' : 'ログアウト'}
        </Button>
    );
}
