// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import 'server-only';

import { randomBytes } from 'node:crypto';

import { and, eq, inArray } from 'drizzle-orm';
import { z } from 'zod';

import { participantReplyAddresses } from '@/db/schema';
import { getEnvironmentValueOr } from '@/utils/environ';

import type { DatabaseOrTransaction } from '@/lib/database';
import type { ImapConfig } from '@/lib/imap';


/** 識別子に使用する文字（メールアドレスの大文字・小文字が変わっても区別できるよう、小文字と数字だけにする） */
const REPLY_KEY_CHARACTERS = 'abcdefghijklmnopqrstuvwxyz234567';

/** 識別子の長さ（1文字あたり5ビット、合計130ビット） */
const REPLY_KEY_LENGTH = 26;

/** メールアドレスの `@` より前の長さの上限（RFC 5321） */
const MAX_LOCAL_PART_LENGTH = 64;

/** 受信用のメールアドレス */
export type InboundAddress = { local: string; domain: string };

/** 参加者からのメールを受信するための設定 */
export type InboundMailConfig = {
    imap: ImapConfig;
    address: InboundAddress;
};

const configSchema = z.object({
    IMAP_HOST: z.string().min(1),
    IMAP_PORT: z.union([z.literal(''), z.coerce.number().int().min(1).max(65_535)]),
    IMAP_SECURITY: z.enum(['', 'implicit', 'starttls', 'none']),
    IMAP_USER: z.string().min(1),
    IMAP_PASSWORD: z.string().min(1),
    INBOUND_MAIL_ADDRESS: z.email().refine((address) => (
        address.lastIndexOf('@') + 1 + REPLY_KEY_LENGTH <= MAX_LOCAL_PART_LENGTH
    )),
});


/**
 * 参加者からのメールを受信するための設定を読み込む。
 *
 * @returns 設定（`IMAP_HOST` が未設定で、受信機能を使わない場合は `null`）
 * @throws 設定に誤りがある場合にエラーを投げる
 */
export async function loadInboundMailConfig(): Promise<InboundMailConfig | null> {
    const names = Object.keys(configSchema.shape);
    const values = await Promise.all(names.map(async (name) => [name, await getEnvironmentValueOr(name, '')] as const));
    const environment = Object.fromEntries(values);
    if (!environment.IMAP_HOST) return null;

    const parsed = configSchema.safeParse(environment);
    if (!parsed.success) {
        // 値（パスワードなど）は含めず、項目名だけを伝える
        const invalid = [...new Set(parsed.error.issues.map((issue) => String(issue.path[0])))];
        throw new Error(`Invalid inbound mail settings: ${invalid.join(', ')}`);
    }
    const security = parsed.data.IMAP_SECURITY || 'implicit';
    const address = parsed.data.INBOUND_MAIL_ADDRESS.toLowerCase();
    const separator = address.lastIndexOf('@');
    return {
        imap: {
            host: parsed.data.IMAP_HOST,
            port: parsed.data.IMAP_PORT || (security === 'implicit' ? 993 : 143),
            security,
            user: parsed.data.IMAP_USER,
            password: parsed.data.IMAP_PASSWORD,
        },
        address: { local: address.slice(0, separator), domain: address.slice(separator + 1) },
    };
}


/**
 * 参加者からのメールを受信するための設定を取得する。設定に誤りがある場合は、未設定として扱う。
 *
 * @returns 設定（受信機能を利用できない場合は `null`）
 */
export async function getInboundMailConfig(): Promise<InboundMailConfig | null> {
    try {
        return await loadInboundMailConfig();
    } catch {
        return null; // 誤りの内容は、サーバーの起動時にログへ出力している
    }
}


/**
 * 文字列に含まれる、参加者ごとの返信先アドレスに一致する正規表現を生成する。
 *
 * @param address - 受信用のメールアドレス
 * @returns 正規表現（1つ目のグループが識別子）
 */
export function createReplyAddressPattern({ local, domain }: InboundAddress): RegExp {
    const key = `([${REPLY_KEY_CHARACTERS}]{${REPLY_KEY_LENGTH}})`;
    return new RegExp(String.raw`(?<![\w.+-])${RegExp.escape(local)}\+${key}@${RegExp.escape(domain)}(?![\w-])`, 'gi');
}


/**
 * メールアドレスが、このアプリの受信用アドレス（`+` 以降の付いたものを含む）であるかを判定する。
 *
 * @param email - 判定するメールアドレス
 * @param address - 受信用のメールアドレス
 * @returns 受信用アドレスであれば true
 */
export function isInboundAddress(email: string, { local, domain }: InboundAddress): boolean {
    const normalized = email.trim().toLowerCase();
    if (!normalized.endsWith(`@${domain}`)) return false;
    const localPart = normalized.slice(0, -(domain.length + 1));
    return localPart === local || localPart.startsWith(`${local}+`);
}


function generateReplyKey(): string {
    // 文字の種類が32（256の約数）のため、余りを取っても偏らない
    return Array.from(randomBytes(REPLY_KEY_LENGTH), (byte) => REPLY_KEY_CHARACTERS[byte % 32]).join('');
}


/**
 * 参加者ごとの返信先アドレスを取得する（未発行の参加者には発行する）。
 *
 * 参加者宛てのメールの `replyTo` に指定すると、返信が管理画面の「メッセージ」に届く。
 *
 * @param database - データベースクライアントまたはトランザクション
 * @param eventId - イベントID
 * @param userIds - 参加者のユーザーID
 * @returns ユーザーIDをキーとする返信先アドレス（受信機能を利用できない場合は空）
 */
export async function getReplyAddresses(
    database: DatabaseOrTransaction,
    eventId: string,
    userIds: string[],
): Promise<Map<string, string>> {
    const config = await getInboundMailConfig();
    if (!config || userIds.length === 0) return new Map();

    await database.insert(participantReplyAddresses)
        .values(userIds.map((userId) => ({ eventId, userId, key: generateReplyKey() })))
        .onConflictDoNothing({ target: [participantReplyAddresses.eventId, participantReplyAddresses.userId] });
    const addresses = await database
        .select({ userId: participantReplyAddresses.userId, key: participantReplyAddresses.key })
        .from(participantReplyAddresses)
        .where(and(eq(participantReplyAddresses.eventId, eventId), inArray(participantReplyAddresses.userId, userIds)));
    const { local, domain } = config.address;
    return new Map(addresses.map(({ userId, key }) => [userId, `${local}+${key}@${domain}`]));
}


/**
 * 1人の参加者の返信先アドレスを取得する。
 *
 * @param database - データベースクライアントまたはトランザクション
 * @param eventId - イベントID
 * @param userId - 参加者のユーザーID
 * @returns 返信先アドレス（受信機能を利用できない場合は `undefined`）
 */
export async function getReplyAddress(
    database: DatabaseOrTransaction,
    eventId: string,
    userId: string,
): Promise<string | undefined> {
    const addresses = await getReplyAddresses(database, eventId, [userId]);
    return addresses.get(userId);
}
