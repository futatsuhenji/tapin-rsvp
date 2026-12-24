// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import 'server-only';

/**
 * サービス運営者の情報（名称が未設定の場合は `null`）
 *
 * ビルド時に値が埋め込まれるように、`process.env.NEXT_PUBLIC_*` を直接参照する必要がある。
 */
export const OPERATOR = process.env.NEXT_PUBLIC_OPERATOR_NAME
    ? {
        name: process.env.NEXT_PUBLIC_OPERATOR_NAME,
        address: process.env.NEXT_PUBLIC_OPERATOR_ADDRESS,
        email: process.env.NEXT_PUBLIC_OPERATOR_EMAIL,
        url: process.env.NEXT_PUBLIC_OPERATOR_URL,
        /** 自由記述（改行を含められる） */
        note: process.env.NEXT_PUBLIC_OPERATOR_NOTE,
    }
    : null;
