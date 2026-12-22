// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

/** データの取得状況 */
export type FetchState = 'idle' | 'loading' | 'error';

/** 保存などの操作の状況 */
export type SaveState = 'idle' | 'saving' | 'saved' | 'error';
