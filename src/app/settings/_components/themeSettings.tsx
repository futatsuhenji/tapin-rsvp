// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useState, useTransition } from 'react';

import { saveTheme } from '../actions';
import { Card, CardHeader } from '@/components/ui/card';
import { Message } from '@/components/ui/message';
import { cn } from '@/lib/utils';
import { THEMES } from '@/utils/theme';

import type { Theme } from '@/utils/theme';

const THEME_LABELS: Record<Theme, string> = {
    system: '端末の設定に合わせる',
    light: 'ライト',
    dark: 'ダーク',
};

/** 画面の配色の設定（選択するとすぐに反映される） */
export default function ThemeSettings({ initialTheme }: { initialTheme: Theme }) {
    const [theme, setTheme] = useState(initialTheme);
    const [isSaving, startTransition] = useTransition();
    const [failed, setFailed] = useState(false);

    const handleChange = (next: Theme) => {
        const previous = theme;
        setTheme(next);
        setFailed(false);
        startTransition(async () => {
            try {
                // Cookieの更新に合わせてレイアウトが再描画され、配色が切り替わる
                await saveTheme(next);
            } catch (e) {
                console.error(e);
                setTheme(previous);
                setFailed(true);
            }
        });
    };

    return (
        <Card as="section">
            <CardHeader title="画面の配色" description="このブラウザでの表示にだけ適用されます。" />
            <fieldset disabled={isSaving} className="mt-4">
                <legend className="sr-only">画面の配色</legend>
                <div className="flex flex-col gap-1 sm:flex-row sm:gap-2">
                    {THEMES.map((value) => (
                        <label
                            key={value}
                            className={cn(
                                'flex min-h-11 cursor-pointer items-center gap-2 rounded-md px-3 text-sm',
                                'hover:bg-muted has-checked:bg-accent has-checked:font-bold',
                                'has-focus-visible:outline-2 has-focus-visible:outline-ring',
                            )}
                        >
                            <input
                                type="radio"
                                name="theme"
                                value={value}
                                checked={theme === value}
                                onChange={() => handleChange(value)}
                                className="h-4 w-4 accent-primary outline-none"
                            />
                            {THEME_LABELS[value]}
                        </label>
                    ))}
                </div>
            </fieldset>
            {failed && <Message tone="error" className="mt-3">配色を変更できませんでした</Message>}
        </Card>
    );
}
