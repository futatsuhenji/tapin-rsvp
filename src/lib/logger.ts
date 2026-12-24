// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import 'server-only';

import pino from 'pino';

import type { Logger } from 'pino';


const globalForLogger = globalThis as unknown as { logger?: Logger };

const isDevelopment = process.env.NODE_ENV === 'development';


/**
 * サーバー側で使用するロガー。標準出力に、レベルと時刻を付けて出力する。
 *
 * 出力する最低レベルは環境変数 `LOG_LEVEL` で変更できる。
 * 開発環境では読みやすく整形し、それ以外では1行1件のJSONで出力する。
 *
 * @example
 * ```ts
 * logger.error({ err: e }, 'Failed to send mail');
 * ```
 */
export const logger = globalForLogger.logger ??= pino({
    level: process.env.LOG_LEVEL || (isDevelopment ? 'debug' : 'info'),
    base: undefined,
    timestamp: pino.stdTimeFunctions.isoTime,
    formatters: { level: (label) => ({ level: label }) },
    transport: isDevelopment
        ? { target: 'pino-pretty', options: { translateTime: 'SYS:yyyy-mm-dd HH:MM:ss.l' } }
        : undefined,
});
