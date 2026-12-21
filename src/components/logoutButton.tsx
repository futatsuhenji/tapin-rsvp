// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useState } from 'react';

import { logout } from '@/app/logout/actions';


export default function LogoutButton() {
    const [isLoggingOut, setIsLoggingOut] = useState(false);

    const handleLogout = async () => {
        setIsLoggingOut(true);
        try {
            await logout();
            // クライアント側に残る状態も破棄するため、画面遷移ではなく再読み込みでログインページへ移動する
            globalThis.location.assign('/login');
        } catch (e) {
            console.error(e);
            alert('ログアウトに失敗しました。時間をおいて再度お試しください。');
            setIsLoggingOut(false);
        }
    };

    return (
        <button
            type="button"
            onClick={() => void handleLogout()}
            disabled={isLoggingOut}
            className={[
                'inline-flex items-center justify-center rounded-md border border-gray-200 bg-white px-4 py-2',
                'text-sm font-semibold text-gray-700 shadow-sm transition hover:border-gray-300',
                'disabled:cursor-not-allowed disabled:opacity-60',
            ].join(' ')}
        >
            {isLoggingOut ? 'ログアウト中…' : 'ログアウト'}
        </button>
    );
}
