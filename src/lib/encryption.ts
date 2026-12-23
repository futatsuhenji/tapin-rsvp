// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import 'server-only';

import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

import { getEnvironmentValueOr } from '@/utils/environ';


const ALGORITHM = 'aes-256-gcm';

/** 暗号化した値の形式のバージョン（方式や鍵を変更するときに区別するため、値の先頭に付ける） */
const FORMAT_VERSION = 'v1';

const KEY_BYTES = 32;
const IV_BYTES = 12;
const AUTH_TAG_BYTES = 16;


/**
 * 暗号鍵（環境変数 `ENCRYPTION_KEY`、32バイトをBase64で表したもの）を取得する。
 *
 * @returns 暗号鍵（未設定の場合は `null`）
 * @throws 鍵の長さが正しくない場合にエラーを投げる
 */
async function getEncryptionKey(): Promise<Buffer | null> {
    const encoded = await getEnvironmentValueOr('ENCRYPTION_KEY', '');
    if (!encoded) return null;
    const key = Buffer.from(encoded, 'base64');
    if (key.length !== KEY_BYTES) {
        throw new Error(`ENCRYPTION_KEY must be ${KEY_BYTES} bytes encoded in Base64`);
    }
    return key;
}


/**
 * 暗号鍵が設定されているかを確認する。
 *
 * @returns 正しい形式の鍵が設定されていれば true
 */
export async function hasEncryptionKey(): Promise<boolean> {
    try {
        return (await getEncryptionKey()) !== null;
    } catch (e) {
        console.error('Invalid encryption key:', e);
        return false;
    }
}


/**
 * 文字列をAES-256-GCMで暗号化する。
 *
 * @param plaintext - 暗号化する文字列
 * @param context - 値の用途と持ち主を表す文字列。復号時に同じ値が必要で、別の行への値の付け替えを防ぐ
 * @returns 暗号化した値
 */
export async function encryptText(plaintext: string, context: string): Promise<string> {
    const key = await getEncryptionKey();
    if (!key) throw new Error('ENCRYPTION_KEY is not set');
    const iv = randomBytes(IV_BYTES);
    const cipher = createCipheriv(ALGORITHM, key, iv, { authTagLength: AUTH_TAG_BYTES });
    cipher.setAAD(Buffer.from(context, 'utf8'));
    const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    return [
        FORMAT_VERSION,
        ...[iv, cipher.getAuthTag(), ciphertext].map((part) => part.toString('base64url')),
    ].join('.');
}


/**
 * `encryptText` で暗号化した値を復号する。
 *
 * @param encrypted - 暗号化した値
 * @param context - 暗号化時に指定した文字列
 * @returns 元の文字列
 * @throws 鍵が異なる場合や、値が改ざんされている場合にエラーを投げる
 */
export async function decryptText(encrypted: string, context: string): Promise<string> {
    const key = await getEncryptionKey();
    if (!key) throw new Error('ENCRYPTION_KEY is not set');
    const [version, ...parts] = encrypted.split('.');
    if (version !== FORMAT_VERSION || parts.length !== 3) throw new Error('Unsupported encrypted value');
    const [iv, authTag, ciphertext] = parts.map((part) => Buffer.from(part, 'base64url'));
    const decipher = createDecipheriv(ALGORITHM, key, iv, { authTagLength: AUTH_TAG_BYTES });
    decipher.setAAD(Buffer.from(context, 'utf8'));
    decipher.setAuthTag(authTag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
}
