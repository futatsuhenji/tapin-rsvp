// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import 'server-only';

import { createHash } from 'node:crypto';

import { convert } from 'html-to-text';
import PostalMime, { addressParser } from 'postal-mime';

import { isInboundAddress } from '@/utils/inboundMail';

import type { Email } from 'postal-mime';
import type { InboundAddress } from '@/utils/inboundMail';


/** 取り出す本文の最大文字数（保存する文字数の上限は、秘密情報を取り除いた後に別途適用する） */
const MAX_TEXT_LENGTH = 100_000;

const MAX_ADDRESS_LENGTH = 320;
const MAX_ATTACHMENTS = 20;
const MAX_ATTACHMENT_NAME_LENGTH = 200;

/** 改行とタブ以外の制御文字と、文字の並び順を変えて表示を偽装できる文字 */
const UNSAFE_CHARACTERS = /(?![\t\n])[\p{Cc}\u202A-\u202E\u2066-\u2069]/gu;

/** 返信のヘッダーにそのまま使用できるMessage-ID */
const MESSAGE_ID_PATTERN = /^<[\u0021-\u003B\u003D\u003F-\u007E]{1,500}>$/;

const AUTOMATIC_PRECEDENCES = new Set(['bulk', 'junk', 'list', 'auto_reply']);

/**
 * メールの種類。
 *
 * - `personal`: 人が書いたメール
 * - `automatic`: 不在通知や不達通知など、自動で送信されたメール
 * - `own`: このアプリが送信したメール
 */
export type ReceivedMailKind = 'personal' | 'automatic' | 'own';

/** 受信したメールから取り出した内容 */
export type ReceivedMail = {
    kind: ReceivedMailKind;
    /** 差出人のアドレス（偽装できる。複数書かれている場合はすべて） */
    senders: string[];
    /** 件名（改行を含まない） */
    subject: string;
    /** 本文（プレーンテキスト） */
    text: string;
    /** 本文が長すぎるため、途中までしか含まれないか */
    isTextTruncated: boolean;
    attachmentNames: string[];
    messageId: string | null;
    /** 同じメールかどうかを判定するための値 */
    fingerprint: string;
};


/**
 * 受信した文字列から、表示を乱す制御文字などを取り除く。
 *
 * @param text - 受信した文字列
 * @returns 改行を `\n` に統一した文字列
 */
function cleanText(text: string): string {
    return text
        .toWellFormed()
        .replaceAll(/\r\n?|[\u2028\u2029]/g, '\n')
        .replaceAll(UNSAFE_CHARACTERS, '');
}


/**
 * 受信した文字列を、改行を含まない1行の文字列にする。
 *
 * @param text - 受信した文字列
 * @returns 1行の文字列
 */
function toSingleLine(text: string): string {
    return cleanText(text).replaceAll(/\s+/g, ' ').trim();
}


/**
 * HTMLメールの本文を、プレーンテキストに変換する。画像は読み込まない。
 *
 * @param html - 本文のHTML
 * @returns プレーンテキスト
 */
function convertHtml(html: string): string {
    const heading = { options: { uppercase: false } };
    return convert(html, {
        wordwrap: false,
        limits: { maxInputLength: 2_000_000, maxDepth: 100 },
        selectors: [
            { selector: 'img', format: 'skip' },
            { selector: 'a', options: { hideLinkHrefIfSameAsText: true } },
            ...['h1', 'h2', 'h3', 'h4', 'h5', 'h6'].map((selector) => ({ selector, ...heading })),
        ],
    });
}


function getHeaderValues(mail: Email, name: string): string[] {
    return mail.headers.filter(({ key }) => key === name).map(({ value }) => value.trim());
}


function getAddresses(mail: Email, name: string): string[] {
    return getHeaderValues(mail, name)
        .flatMap((value) => addressParser(value, { flatten: true }))
        .map(({ address }) => toSingleLine(address ?? '').slice(0, MAX_ADDRESS_LENGTH))
        .filter(Boolean);
}


function isAutomatic(mail: Email, senders: string[]): boolean {
    const hasValue = (name: string, matches: (value: string) => boolean) => (
        getHeaderValues(mail, name).some((value) => matches(value.toLowerCase()))
    );
    return hasValue('auto-submitted', (value) => !/^no\b/.test(value))
        || hasValue('precedence', (value) => AUTOMATIC_PRECEDENCES.has(value))
        || hasValue('return-path', (value) => value === '<>')
        || hasValue('content-type', (value) => value.startsWith('multipart/report'))
        || ['x-autoreply', 'x-autorespond', 'x-auto-reply'].some((name) => hasValue(name, () => true))
        || senders.some((sender) => /^(?:mailer-daemon|postmaster)@/i.test(sender));
}


function getKind(mail: Email, senders: string[], address: InboundAddress): ReceivedMailKind {
    // 参加者宛てのメールには、必ず受信用アドレスを返信先として付けている
    const isOwn = [...senders, ...getAddresses(mail, 'reply-to')].some((value) => isInboundAddress(value, address));
    if (isOwn) return 'own';
    return isAutomatic(mail, senders) ? 'automatic' : 'personal';
}


async function parseSource(source: Uint8Array): Promise<Email> {
    const options = { maxNestingDepth: 50, maxPartCount: 1000, maxHeadersSize: 512 * 1024 };
    try {
        return await PostalMime.parse(source, options);
    } catch {
        // 構造が異常なメールも、届いたことがわかるようにヘッダーだけは読み取る
        const headerEnd = Buffer.from(source).indexOf('\r\n\r\n');
        const mail = await PostalMime.parse(source.subarray(0, headerEnd === -1 ? undefined : headerEnd), options);
        return { ...mail, text: '（本文を読み取れませんでした）' };
    }
}


function getText(mail: Email): string {
    if (mail.text?.trim()) return mail.text;
    if (!mail.html) return '';
    try {
        return convertHtml(mail.html);
    } catch {
        return '（本文を読み取れませんでした）';
    }
}


/**
 * 受信したメールを解析する。
 *
 * @param source - メールのソース（途中で切れていてもよい）
 * @param address - 受信用のメールアドレス
 * @returns メールの内容
 * @throws ヘッダーも読み取れない場合にエラーを投げる
 */
export async function parseReceivedMail(source: Uint8Array, address: InboundAddress): Promise<ReceivedMail> {
    const mail = await parseSource(source);
    const senders = getAddresses(mail, 'from');
    const text = cleanText(getText(mail)).replaceAll(/\n{4,}/g, '\n'.repeat(3)).trim();
    const messageId = mail.messageId?.trim() ?? '';

    const fingerprint = createHash('sha256');
    for (const name of ['message-id', 'date', 'from', 'subject']) {
        fingerprint.update(JSON.stringify(getHeaderValues(mail, name)));
    }
    if (!messageId) fingerprint.update(text);

    return {
        kind: getKind(mail, senders, address),
        senders,
        subject: toSingleLine(mail.subject ?? ''),
        text: text.slice(0, MAX_TEXT_LENGTH),
        isTextTruncated: text.length > MAX_TEXT_LENGTH,
        attachmentNames: mail.attachments
            .slice(0, MAX_ATTACHMENTS)
            .map(({ filename }) => toSingleLine(filename ?? '').slice(0, MAX_ATTACHMENT_NAME_LENGTH) || '名前のないファイル'),
        messageId: MESSAGE_ID_PATTERN.test(messageId) ? messageId : null,
        fingerprint: fingerprint.digest('hex'),
    };
}
