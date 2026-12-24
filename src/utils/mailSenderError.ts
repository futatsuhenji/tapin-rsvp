// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * イベントの送信元（連携したGmailなど）に原因があり、メールを送信できないことを表すエラー。
 *
 * 宛先に原因がないため、参加者の不達として記録しない。`message` は利用者にそのまま表示する。
 */
export class MailSenderUnavailableError extends Error {
    override name = 'MailSenderUnavailableError';
}
