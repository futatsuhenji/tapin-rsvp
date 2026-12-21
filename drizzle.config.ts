// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import { existsSync, readFileSync } from 'node:fs';

import { defineConfig } from 'drizzle-kit';


if (existsSync('.env')) process.loadEnvFile('.env');


/**
 * 環境変数を取得する。もし存在しなければ空文字列を返す。
 *
 * この関数はDockerのシークレット管理に対応している。
 * 具体的には、環境変数 `KEY` が設定されていればその値を返し、
 * そうでなければ `${KEY}_FILE` 環境変数で指定されたファイルの内容を返す。
 *
 * @param key - 環境変数のキー
 * @returns - 環境変数の値、または空文字列
 */
function getEnvironmentValue(key: string): string {
    const shellEnvironmentValue = process.env[key];
    if (shellEnvironmentValue !== undefined) return shellEnvironmentValue;

    const filePath = process.env[`${key}_FILE`];
    return filePath && existsSync(filePath) ? readFileSync(filePath, 'utf8').trim() : '';
}


/** Drizzle Kit設定 */
export default defineConfig({
    dialect: 'postgresql',
    schema: './src/db/schema.ts',
    out: './drizzle',
    dbCredentials: {
        url: getEnvironmentValue('DATABASE_URL'),
    },
    strict: true,
    verbose: true,
});
