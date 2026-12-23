// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import 'server-only';

import { createHash } from 'node:crypto';

import { importPKCS8, SignJWT } from 'jose';
import { z } from 'zod';

import { toOffsetDateTime } from '@/utils/dateTime';
import { getEnvironmentValueOr } from '@/utils/environ';

import type { ReceptionPass } from '@/utils/receptionPass';


const SAVE_URL = 'https://pay.google.com/gp/v/save/';

/** 保存用リンクの長さの上限（これより長いと、ブラウザーで途中までしか読み込まれないことがある） */
const MAX_SAVE_URL_LENGTH = 1800;

/** リンクを短くするときに、各項目に残す最低限の文字数 */
const MIN_TEXT_LENGTH = 10;

const serviceAccountSchema = z.object({
    client_email: z.string().min(1),
    private_key: z.string().min(1),
});

/** リンクの長さに合わせて文字列を省略した、パスに載せる内容 */
type TicketContent = ReceptionPass & {
    /** 会場の住所（イベントの場所は1つの文字列なので、会場名と同じ内容にする） */
    address: string | null;
};

type GoogleWalletConfig = {
    issuerId: string;
    serviceAccountEmail: string;
    privateKey: CryptoKey;
};

let configPromise: Promise<GoogleWalletConfig | null> | undefined;


async function loadConfig(): Promise<GoogleWalletConfig | null> {
    const issuerId = await getEnvironmentValueOr('GOOGLE_WALLET_ISSUER_ID', '');
    if (!issuerId) return null;
    try {
        const key = serviceAccountSchema.parse(
            JSON.parse(await getEnvironmentValueOr('GOOGLE_WALLET_SERVICE_ACCOUNT_KEY', '')),
        );
        return {
            issuerId,
            serviceAccountEmail: key.client_email,
            privateKey: await importPKCS8(key.private_key, 'RS256'),
        };
    } catch {
        // 例外には鍵の一部が含まれることがあるため、内容は出力しない
        console.error('GOOGLE_WALLET_SERVICE_ACCOUNT_KEY is missing or invalid. Google Wallet is disabled.');
        return null;
    }
}


/**
 * Google ウォレットの設定を取得する。
 *
 * @returns 設定（設定されていないか、正しくない場合は null）
 */
export function getGoogleWalletConfig(): Promise<GoogleWalletConfig | null> {
    configPromise ??= loadConfig();
    return configPromise;
}


function hashId(...parts: string[]): string {
    return createHash('sha256').update(JSON.stringify(parts)).digest('base64url').slice(0, 16);
}


function localized(value: string) {
    return { defaultValue: { language: 'ja', value } };
}


/**
 * イベントチケットのクラス（イベントの情報）とオブジェクト（参加者の情報）を組み立てる。
 *
 * クラスは同じIDのすべてのパスで共有されるため、IDには内容のハッシュを使う。
 * これにより、イベント情報の変更後に保存したパスには新しい情報が載り、保存済みのパスは変わらない。
 */
function buildTicket(issuerId: string, pass: TicketContent) {
    const classContent = {
        issuerName: pass.groupName ?? 'Tap\'n出欠',
        eventName: localized(pass.eventName),
        // 会場には、名前と住所の両方が必須
        ...(pass.place && pass.address && {
            venue: { name: localized(pass.place), address: localized(pass.address) },
        }),
        ...(pass.startsAt && {
            dateTime: {
                start: toOffsetDateTime(pass.startsAt),
                ...(pass.endsAt && { end: toOffsetDateTime(pass.endsAt) }),
            },
        }),
        reviewStatus: 'UNDER_REVIEW',
    };
    const classId = `${issuerId}.${hashId(pass.eventId, JSON.stringify(classContent))}`;
    const objectContent = {
        classId,
        state: 'ACTIVE',
        ...(pass.participantName && { ticketHolderName: pass.participantName }),
        barcode: { type: 'QR_CODE', value: pass.checkinUrl },
    };
    return {
        eventTicketClasses: [{ id: classId, ...classContent }],
        eventTicketObjects: [{
            id: `${issuerId}.${hashId(pass.userId, JSON.stringify(objectContent))}`,
            ...objectContent,
        }],
    };
}


/**
 * パスの文字列を1つ選び、1割ほど短くする。
 *
 * 会場名と重複している住所を最初に短くし、それでも足りなければ、最も長いものから短くする。
 *
 * @returns 短くした内容（これ以上短くできない場合は null）
 */
function shortenText(content: TicketContent): TicketContent | null {
    const texts = (['address', 'eventName', 'groupName', 'place', 'participantName'] as const)
        .map((key) => ({ key, characters: [...(content[key] ?? '').replace(/…$/, '')] }))
        .filter(({ characters }) => characters.length > MIN_TEXT_LENGTH)
        .toSorted((a, b) => b.characters.length - a.characters.length);
    const target = texts.find(({ key }) => key === 'address') ?? texts.at(0);
    if (!target) return null;
    const length = Math.max(Math.floor(target.characters.length * 0.9), MIN_TEXT_LENGTH);
    return { ...content, [target.key]: `${target.characters.slice(0, length).join('')}…` };
}


/**
 * 「Google ウォレットに追加」のリンクを生成する。
 *
 * クラスもオブジェクトもJWTに含めるため、事前にREST APIで作成する必要はない（追加したときにGoogle側で作成される）。
 * リンクが長くなりすぎる場合は、イベント名などを省略する。
 *
 * @param config - Google ウォレットの設定
 * @param pass - パスに載せる内容
 * @returns 参加者が開くURL
 */
export async function buildGoogleWalletSaveUrl(config: GoogleWalletConfig, pass: ReceptionPass): Promise<string> {
    let content: TicketContent = { ...pass, address: pass.place };
    for (;;) {
        const token = await new SignJWT({
            typ: 'savetowallet',
            origins: [],
            payload: buildTicket(config.issuerId, content),
        })
            .setProtectedHeader({ alg: 'RS256', typ: 'JWT' })
            .setIssuer(config.serviceAccountEmail)
            .setAudience('google')
            .setIssuedAt()
            .sign(config.privateKey);
        const url = `${SAVE_URL}${token}`;
        if (url.length <= MAX_SAVE_URL_LENGTH) return url;
        const shortened = shortenText(content);
        if (!shortened) return url;
        content = shortened;
    }
}
