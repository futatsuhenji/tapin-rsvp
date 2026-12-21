// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use server';

import { z } from 'zod';

import { getMailTransporter } from '@/lib/nodemailer';
import { failure, success } from '@/utils/action';
import { getEmailVerificationToken } from '@/utils/auth';
import { getEnvironmentValueOrThrow } from '@/utils/environ';

import type { ActionResult } from '@/utils/action';


/**
 * メールアドレス認証メールを送信する。
 *
 * @param email - 認証するメールアドレス
 * @param redirectUrl - 認証後のリダイレクト先
 */
export async function requestEmailVerification(email: string, redirectUrl?: string): Promise<ActionResult> {
    const parsed = z.object({ email: z.email(), redirectUrl: z.string().optional() }).safeParse({ email, redirectUrl });
    if (!parsed.success) return failure('メールアドレスが正しくありません。');

    const transporter = await getMailTransporter();
    const token = await getEmailVerificationToken(parsed.data.email);
    const verifyUrl = new URL('/api/auth/email/verify', process.env.NEXT_PUBLIC_APP_URL!);
    verifyUrl.searchParams.set('token', token);
    if (parsed.data.redirectUrl) verifyUrl.searchParams.set('redirectUrl', parsed.data.redirectUrl);

    await transporter.sendMail({
        from: `Tap'in出欠 <${await getEnvironmentValueOrThrow('SMTP_USER')}>`,
        to: parsed.data.email,
        subject: '【Tap\'in出欠】メールアドレス認証',
        html: `
            <!DOCTYPE html>
            <html lang="ja">
                <body>
                    <p>Tap'in出欠をご利用いただき、ありがとうございます。</p>
                    <p>以下のリンクをクリックして、メールアドレスの認証を完了してください。</p>
                    <p><a href="${verifyUrl.toString()}">メールアドレスを認証する</a></p>
                    <p>このリンクの有効期限は5分間です。</p>
                    <p>もしこのメールに心当たりがない場合は、破棄してください。</p>
                </body>
            </html>
        `,
    });
    return success();
}
