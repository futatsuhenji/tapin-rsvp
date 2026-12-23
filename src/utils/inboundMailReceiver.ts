// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import 'server-only';

import { createHash } from 'node:crypto';

import { and, eq, gt, inArray, lt, lte, ne, sql } from 'drizzle-orm';

import { DirectMailForwarding } from '@/db/enums';
import {
    attendances,
    directMailForwards,
    directMails,
    inboundMailboxes,
    participantReplyAddresses,
    users,
} from '@/db/schema';
import { getDatabase } from '@/lib/database';
import { withImapClient } from '@/lib/imap';
import { findForwardingRecipients } from '@/utils/eventAdministrators';
import { createReplyAddressPattern, isInboundAddress } from '@/utils/inboundMail';
import { parseReceivedMail } from '@/utils/receivedMail';

import type { ImapFlow } from 'imapflow';
import type { Database, Transaction } from '@/lib/database';
import type { InboundMailConfig } from '@/utils/inboundMail';
import type { ReceivedMail } from '@/utils/receivedMail';


/** 1度にヘッダーを確認するメールの数 */
const HEADER_BATCH_SIZE = 200;

/** 1通のメールから読み込む大きさの上限（バイト）。超えた部分は読み込まない */
const MAX_SOURCE_SIZE = 1024 * 1024 * 2;

/** 保存する件名と本文の最大文字数 */
const MAX_TITLE_LENGTH = 200;
const MAX_CONTENT_LENGTH = 20_000;

/** 1通のメールで受け付ける宛先（参加者ごとの返信先アドレス）の数の上限 */
const MAX_TARGETS_PER_MAIL = 5;

/** 転送と保存の数を制限する期間（ミリ秒） */
const LIMIT_WINDOW_MS = 1000 * 60 * 60;
/** 期間内に転送するメールの数の上限（参加者1人あたり・イベントあたり） */
const FORWARD_LIMIT_PER_PARTICIPANT = 10;
const FORWARD_LIMIT_PER_EVENT = 100;
/** 期間内に保存するメールの数の上限（参加者1人あたり） */
const STORE_LIMIT_PER_PARTICIPANT = 100;

/** 宛先が書かれるヘッダー（メールサーバーが付けるものを含む） */
const RECIPIENT_HEADERS = ['delivered-to', 'x-original-to', 'envelope-to', 'x-envelope-to', 'to', 'cc'];

/** メールの宛先となった参加者 */
type Target = { key: string; eventId: string; userId: string; email: string; secret: string | null };

/** 保存する、メールサーバー上のメール */
type InboundMessage = {
    uid: number;
    receivedAt: Date;
    /** 大きすぎるため、途中までしか読み込んでいないか */
    isPartial: boolean;
    mail: ReceivedMail;
};


/**
 * 参加者の秘密値を取り除く。
 *
 * 返信には元のメールが引用されるため、そのままでは、本人の代わりに出欠を回答できるリンクが管理者に見えてしまう。
 *
 * @param text - 受信したメールの件名または本文
 * @param target - メールの宛先となった参加者
 * @param config - 受信機能の設定
 * @returns 秘密値を取り除いた文字列
 */
function redactSecrets(text: string, { secret }: Target, { address }: InboundMailConfig): string {
    let redacted = text;
    if (secret) {
        // 引用の際に、途中で改行されたり引用符が入ったりしていても見つける
        const pattern = [...secret].map((character) => RegExp.escape(character)).join(String.raw`[\s>]*`);
        redacted = redacted.replaceAll(new RegExp(pattern, 'gi'), '（省略）');
    }
    return redacted
        // 参加し直す前の古いリンクや、他の参加者のリンク
        .replaceAll(/((?:attendance|open)(?:\?|%3F)token(?:=|%3D))[\w-]+/gi, '$1（省略）')
        .replaceAll(createReplyAddressPattern(address), `${address.local}@${address.domain}`);
}


/**
 * 受信したメールを管理者へ転送するかを、短時間に届いた数をもとに決める。
 *
 * @param tx - トランザクション
 * @param target - メールの宛先となった参加者
 * @param message - 受信したメール
 * @returns 転送するか（多すぎるため保存もしない場合は `null`）
 */
async function decideForwarding(
    tx: Transaction,
    { eventId, userId }: Target,
    { receivedAt, mail }: InboundMessage,
): Promise<DirectMailForwarding | null> {
    // サーバーの停止中に届いたメールをまとめて処理する場合も正しく数えられるよう、届いた日時で数える
    const isRecent = and(
        eq(directMails.eventId, eventId),
        eq(directMails.isReceived, true),
        gt(directMails.createdAt, new Date(receivedAt.getTime() - LIMIT_WINDOW_MS)),
        lte(directMails.createdAt, receivedAt),
    );
    const participantCount = 1 + await tx.$count(directMails, and(isRecent, eq(directMails.userId, userId)));
    if (participantCount > STORE_LIMIT_PER_PARTICIPANT) return null;
    if (mail.kind === 'automatic') return DirectMailForwarding.AUTOMATIC;

    const eventCount = 1 + await tx.$count(directMails, isRecent);
    if (participantCount > FORWARD_LIMIT_PER_PARTICIPANT || eventCount > FORWARD_LIMIT_PER_EVENT) {
        return DirectMailForwarding.LIMITED;
    }
    return participantCount === FORWARD_LIMIT_PER_PARTICIPANT || eventCount === FORWARD_LIMIT_PER_EVENT
        ? DirectMailForwarding.ENABLED_LAST
        : DirectMailForwarding.ENABLED;
}


/**
 * 受信したメールを保存し、管理者への転送を予約する。すでに保存済みのメールは何もしない。
 *
 * @param tx - トランザクション
 * @param config - 受信機能の設定
 * @param target - メールの宛先となった参加者
 * @param message - 受信したメール
 */
async function saveMail(
    tx: Transaction,
    config: InboundMailConfig,
    target: Target,
    message: InboundMessage,
): Promise<void> {
    const { eventId, userId } = target;
    const { mail, receivedAt, isPartial } = message;
    const forwarding = await decideForwarding(tx, target, message);
    if (!forwarding) {
        console.warn(`Discarded an inbound mail due to the hourly limit (event ${eventId}, UID ${message.uid})`);
        return;
    }

    const content = redactSecrets(mail.text, target, config);
    const [saved] = await tx.insert(directMails)
        .values({
            eventId,
            userId,
            isReceived: true,
            title: redactSecrets(mail.subject, target, config).slice(0, MAX_TITLE_LENGTH) || '（件名なし）',
            content: content.slice(0, MAX_CONTENT_LENGTH),
            secret: null,
            senderEmail: mail.senders.join(', ').slice(0, 1000) || null,
            isSenderMatched: mail.senders.length === 1 && mail.senders[0].toLowerCase() === target.email.toLowerCase(),
            attachmentNames: mail.attachmentNames,
            isTruncated: isPartial || mail.isTextTruncated || content.length > MAX_CONTENT_LENGTH,
            messageId: mail.messageId,
            receivedKey: createHash('sha256').update(JSON.stringify([eventId, userId, mail.fingerprint])).digest('hex'),
            forwarding,
            createdAt: receivedAt,
        })
        .onConflictDoNothing({ target: directMails.receivedKey })
        .returning({ id: directMails.id });
    if (!saved) return;

    if (forwarding !== DirectMailForwarding.ENABLED && forwarding !== DirectMailForwarding.ENABLED_LAST) return;
    const recipients = await findForwardingRecipients(tx, eventId);
    // 管理者のアドレスが受信用アドレスの場合に、転送したメールを再び受信しないようにする
    const forwards = recipients
        .filter(({ email }) => !isInboundAddress(email, config.address))
        .map((recipient) => ({ mailId: saved.id, userId: recipient.id }));
    if (forwards.length > 0) await tx.insert(directMailForwards).values(forwards);
}


/**
 * 前回の続きから確認できるよう、確認を終えたUIDを記録する。
 *
 * 他のプロセスのほうが先に進んでいる場合は、後戻りさせない。
 */
async function saveProgress(
    database: Database | Transaction,
    mailbox: { id: string; uidValidity: number },
    uid: number,
): Promise<void> {
    await database.update(inboundMailboxes)
        .set({ lastUid: uid })
        .where(and(
            eq(inboundMailboxes.id, mailbox.id),
            eq(inboundMailboxes.uidValidity, mailbox.uidValidity),
            lt(inboundMailboxes.lastUid, uid),
        ));
}


/**
 * 前回までに確認を終えたUIDを取得する。
 *
 * @param database - データベースクライアント
 * @param mailbox - メールボックスと、現在のUIDVALIDITY
 * @returns 確認を終えた最後のUID（初回や、UIDが振り直された場合は0）
 */
async function loadProgress(database: Database, mailbox: { id: string; uidValidity: number }): Promise<number> {
    await database.insert(inboundMailboxes)
        .values(mailbox)
        .onConflictDoUpdate({
            target: inboundMailboxes.id,
            set: { uidValidity: mailbox.uidValidity, lastUid: 0 },
            setWhere: ne(inboundMailboxes.uidValidity, sql`excluded.uid_validity`),
        });
    const [progress] = await database
        .select({ lastUid: inboundMailboxes.lastUid })
        .from(inboundMailboxes)
        .where(eq(inboundMailboxes.id, mailbox.id));
    return progress.lastUid;
}


/**
 * 識別子から、メールの宛先となった参加者を取得する。
 *
 * @param database - データベースクライアント
 * @param keys - 識別子
 * @returns 識別子をキーとする参加者（存在しない識別子は含まない）
 */
async function findTargets(database: Database, keys: string[]): Promise<Map<string, Target>> {
    if (keys.length === 0) return new Map();
    const targets = await database
        .select({
            key: participantReplyAddresses.key,
            eventId: participantReplyAddresses.eventId,
            userId: participantReplyAddresses.userId,
            email: users.email,
            secret: attendances.secret,
        })
        .from(participantReplyAddresses)
        .innerJoin(users, eq(users.id, participantReplyAddresses.userId))
        // 参加者から削除された人のメールも、削除を知らずに送っている可能性があるため受け付ける
        .leftJoin(attendances, and(
            eq(attendances.eventId, participantReplyAddresses.eventId),
            eq(attendances.userId, participantReplyAddresses.userId),
        ))
        .where(inArray(participantReplyAddresses.key, keys));
    return new Map(targets.map((target) => [target.key, target]));
}


/**
 * メールの内容を読み込んで解析する。
 *
 * @returns 受信したメール（保存する必要がない場合や、読み取れない場合は `null`）
 */
async function downloadMessage(
    client: ImapFlow,
    config: InboundMailConfig,
    uid: number,
): Promise<InboundMessage | null> {
    const fetched = await client.fetchOne(
        String(uid),
        { size: true, internalDate: true, source: { maxLength: MAX_SOURCE_SIZE } },
        { uid: true },
    );
    if (!fetched || !fetched.source) return null; // 確認中に、他のメールソフトなどで削除された
    const receivedAt = new Date(fetched.internalDate ?? Date.now());
    try {
        const mail = await parseReceivedMail(fetched.source, config.address);
        if (mail.kind === 'own') return null;
        return {
            uid,
            receivedAt: Number.isNaN(receivedAt.getTime()) ? new Date() : receivedAt,
            isPartial: (fetched.size ?? 0) > fetched.source.length,
            mail,
        };
    } catch {
        console.error(`Failed to parse an inbound mail (UID ${uid})`);
        return null;
    }
}


/**
 * 1回分のメールのヘッダーを確認し、参加者からのメールだけを保存する。
 *
 * @param client - 受信用メールボックスを開いたIMAPクライアント
 * @param config - 受信機能の設定
 * @param mailbox - メールボックスと、現在のUIDVALIDITY
 * @param uids - 確認するメールのUID（小さい順）
 */
async function processBatch(
    client: ImapFlow,
    config: InboundMailConfig,
    mailbox: { id: string; uidValidity: number },
    uids: number[],
): Promise<void> {
    const database = await getDatabase();
    const pattern = createReplyAddressPattern(config.address);
    const messages = await client.fetchAll(uids.join(','), { uid: true, headers: RECIPIENT_HEADERS }, { uid: true });
    const keysByUid = new Map(messages.map(({ uid, headers }) => {
        const text = (headers?.toString('latin1') ?? '').replaceAll(/\r?\n(?=[\t ])/g, '');
        const keys = [...text.matchAll(pattern)].map((match) => match[1].toLowerCase());
        return [uid, [...new Set(keys)].slice(0, MAX_TARGETS_PER_MAIL)] as const;
    }));
    const targets = await findTargets(database, [...new Set([...keysByUid.values()].flat())]);

    let unknown = 0;
    for (const uid of uids) {
        const mailTargets = (keysByUid.get(uid) ?? []).flatMap((key) => targets.get(key) ?? []);
        if (mailTargets.length === 0) {
            unknown += 1;
            continue;
        }
        const message = await downloadMessage(client, config, uid);
        if (!message) continue;
        // 保存と進み具合の記録を同時に確定し、途中で停止しても、取りこぼしも二重の転送も起きないようにする
        await database.transaction(async (tx) => {
            for (const target of mailTargets) await saveMail(tx, config, target, message);
            await saveProgress(tx, mailbox, uid);
        });
    }
    await saveProgress(database, mailbox, uids.at(-1)!);
    if (unknown > 0) console.log(`Ignored ${unknown} inbound mail(s) without a valid reply address`);
}


/**
 * 受信用メールボックスに新しく届いたメールを確認し、参加者からのメールを保存する。
 *
 * メールボックスは読み取り専用で開き、メールの削除や既読への変更は行わない。
 * 複数のプロセスで同時に実行しても、同じメールは1度だけ保存・転送される。
 *
 * @param config - 受信機能の設定
 */
export async function receiveMails(config: InboundMailConfig): Promise<void> {
    const database = await getDatabase();
    await withImapClient(config.imap, async (client) => {
        const { uidValidity } = await client.mailboxOpen('INBOX', { readOnly: true });
        const mailbox = { id: `${config.imap.user}@${config.imap.host}`, uidValidity: Number(uidValidity) };
        const lastUid = await loadProgress(database, mailbox);

        const found = await client.search({ uid: `${lastUid + 1}:*` }, { uid: true });
        // `*` は最後のメールを表すため、新しいメールがない場合も最後のメールが含まれる
        const uids = (found || []).filter((uid) => uid > lastUid).toSorted((a, b) => a - b);
        for (let index = 0; index < uids.length; index += HEADER_BATCH_SIZE) {
            await processBatch(client, config, mailbox, uids.slice(index, index + HEADER_BATCH_SIZE));
        }
    });
}
