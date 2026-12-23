// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import 'server-only';

import packageJson from '../../package.json';

/**
 * ソースコードの公開先
 *
 * AGPLにより、改変して公開する場合は、改変後のソースコードの公開先を `package.json` の `homepage` に設定する必要がある。
 */
export const SOURCE_CODE_URL = packageJson.homepage;

/** 本ソフトウェアのライセンス（SPDX識別子） */
export const PROJECT_LICENSE = packageJson.license;

/** 開発者の一覧（メールアドレスは画面に出さないため、含めない） */
export const CONTRIBUTORS = packageJson.contributors.map(({ name, url }) => ({ name, url }));
