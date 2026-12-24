// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import { ButtonLink } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { buildLoginPath } from '@/utils/loginPath';

/** 回答ページを開いた人を、イベントの参加者として特定できないときの案内 */
export default function RespondentRequired({ authenticated, path }: {
    /** ログインまたはメールのリンクにより認証済みか */
    authenticated: boolean;
    /** ログイン後に戻る回答ページのパス */
    path: string;
}) {
    return (
        <Card as="section">
            <h2 className="text-xl font-bold">
                {authenticated ? 'このイベントの参加者として登録されていません' : '回答するには'}
            </h2>
            <p className="mt-2 leading-relaxed">
                {authenticated
                    ? '回答できるのは、このイベントの参加者だけです。届いた案内メールのボタンから開くか、招待メールを受け取ったアドレスでログインしているか確認してください。'
                    : '届いた案内メールのボタンから開くか、招待メールを受け取ったアドレスでログインしてください。'}
            </p>
            {!authenticated && (
                <ButtonLink href={buildLoginPath(path)} variant="primary" className="mt-5">ログイン</ButtonLink>
            )}
        </Card>
    );
}
