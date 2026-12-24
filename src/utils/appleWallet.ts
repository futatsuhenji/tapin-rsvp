// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import 'server-only';

import { createPrivateKey, X509Certificate } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

import { PassType, PKPass } from 'passkit-generator';

import { formatDateTime } from '@/utils/dateTime';
import { getEnvironmentValueOr } from '@/utils/environ';

import type { ReceptionPass } from '@/utils/receptionPass';


/** パスに含める画像と、Appleの中間証明書（WWDR G4）を置いたディレクトリ（next.config.ts でstandaloneの出力に含めている） */
const ASSETS_DIRECTORY = path.join(process.cwd(), 'src/assets/wallet');

const IMAGE_NAMES = ['icon.png', 'icon@2x.png', 'icon@3x.png', 'logo.png', 'logo@2x.png', 'logo@3x.png'];

type AppleWalletConfig = {
    teamId: string;
    passTypeId: string;
    /** パスの証明書（PEM） */
    certificate: string;
    /** 復号済みの秘密鍵（PEM） */
    privateKey: string;
};

let configPromise: Promise<AppleWalletConfig | null> | undefined;


/**
 * PEMの環境変数を読み取る。1行で書かれた場合の `\n` は改行に戻す。
 */
async function getPem(key: string): Promise<string> {
    const value = await getEnvironmentValueOr(key, '');
    return value.replaceAll(String.raw`\n`, '\n');
}


async function loadConfig(): Promise<AppleWalletConfig | null> {
    const teamId = await getEnvironmentValueOr('APPLE_WALLET_TEAM_ID', '');
    const passTypeId = await getEnvironmentValueOr('APPLE_WALLET_PASS_TYPE_ID', '');
    if (!teamId || !passTypeId) return null;
    try {
        const certificate = new X509Certificate(await getPem('APPLE_WALLET_CERTIFICATE'));
        const privateKey = createPrivateKey({
            key: await getPem('APPLE_WALLET_PRIVATE_KEY'),
            passphrase: await getEnvironmentValueOr('APPLE_WALLET_PRIVATE_KEY_PASSPHRASE', ''),
        });
        if (privateKey.asymmetricKeyType !== 'rsa' || !certificate.checkPrivateKey(privateKey)) {
            throw new Error('The private key does not match the certificate.');
        }
        return {
            teamId,
            passTypeId,
            certificate: certificate.toString(),
            privateKey: privateKey.export({ type: 'pkcs8', format: 'pem' }) as string,
        };
    } catch {
        // 例外には鍵の一部が含まれることがあるため、内容は出力しない
        console.error(
            'APPLE_WALLET_CERTIFICATE, APPLE_WALLET_PRIVATE_KEY or APPLE_WALLET_PRIVATE_KEY_PASSPHRASE '
            + 'is missing or invalid. Apple Wallet is disabled.',
        );
        return null;
    }
}


/**
 * Apple ウォレットの設定を取得する。
 *
 * @returns 設定（設定されていないか、正しくない場合は null）
 */
export function getAppleWalletConfig(): Promise<AppleWalletConfig | null> {
    configPromise ??= loadConfig();
    return configPromise;
}


/**
 * Apple ウォレットのパス（.pkpass）を生成する。
 *
 * @param config - Apple ウォレットの設定
 * @param pass - パスに載せる内容
 * @returns .pkpassファイルの内容
 */
export async function buildApplePass(config: AppleWalletConfig, pass: ReceptionPass): Promise<Uint8Array<ArrayBuffer>> {
    const [wwdr, ...images] = await Promise.all(
        ['apple-wwdr-g4.crt', ...IMAGE_NAMES].map((name) => readFile(path.join(ASSETS_DIRECTORY, name))),
    );
    const pkpass = new PKPass(
        Object.fromEntries(IMAGE_NAMES.map((name, index) => [name, images[index]])),
        { wwdr, signerCert: config.certificate, signerKey: config.privateKey },
        {
            // 同じ参加者が追加し直したときは、保存済みのパスを置き換える
            serialNumber: `${pass.eventId}.${pass.userId}`,
            passTypeIdentifier: config.passTypeId,
            teamIdentifier: config.teamId,
            organizationName: 'Tap\'n出欠',
            description: `${pass.eventName}の受付用QRコード`,
            backgroundColor: 'rgb(255, 255, 255)',
            foregroundColor: 'rgb(28, 33, 35)',
            labelColor: 'rgb(0, 88, 104)',
            sharingProhibited: true,
        },
    );

    const startsAt = pass.startsAt && formatDateTime(pass.startsAt.toISOString());
    const endsAt = pass.endsAt && formatDateTime(pass.endsAt.toISOString());
    const event = { key: 'event', label: 'イベント', value: pass.eventName };
    const start = startsAt ? [{ key: 'start', label: '日時', value: startsAt }] : [];
    const place = pass.place ? [{ key: 'place', label: '場所', value: pass.place }] : [];
    const participant = pass.participantName
        ? [{ key: 'participant', label: '参加者', value: pass.participantName }]
        : [];
    const group = pass.groupName ? [{ key: 'group', label: '主催グループ', value: pass.groupName }] : [];
    const ticket = new PassType('eventTicket');
    ticket.primaryFields.push(event);
    ticket.secondaryFields.push(...start, ...place);
    ticket.auxiliaryFields.push(...participant, ...group);
    // 表面では長い文字列が省略されるため、裏面にはすべての情報を載せる
    ticket.backFields.push(
        ...[
            event,
            ...start,
            ...(endsAt ? [{ key: 'end', label: '終了日時', value: endsAt }] : []),
            ...place,
            ...participant,
            ...group,
        ].map((field) => ({ ...field, key: `${field.key}-back` })),
    );
    pkpass.types.push(ticket);

    // 開始時刻が近づくと、ロック画面に表示される（iOS 18以降は relevantDates を使う）
    if (pass.startsAt) {
        pkpass.setRelevantDate(pass.startsAt);
        pkpass.setRelevantDates([{ date: pass.startsAt }]);
    }
    pkpass.setBarcodes({ format: 'PKBarcodeFormatQR', message: pass.checkinUrl, messageEncoding: 'iso-8859-1' });
    return new Uint8Array(pkpass.getAsBuffer());
}
