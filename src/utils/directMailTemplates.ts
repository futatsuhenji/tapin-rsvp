// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import { mailButtons, mailDetails, mailDocument, mailNote, mailText } from '@/utils/mailHtml';

import type { MailBody } from '@/utils/mailTemplates';


/** 転送するメッセージの本文を、案内の文と区別するための枠 */
const QUOTE_STYLE = 'margin:0 0 16px;padding:12px 16px 0;border:1px solid #d1d5db;border-radius:6px;';

/** 差出人が登録されたアドレスと異なる場合の警告 */
export const SENDER_MISMATCH_WARNING
    = '差出人のアドレスが、登録されている参加者のアドレスと異なります。別の人が送った可能性があります。';

/** 添付ファイルがあった場合の案内 */
export const ATTACHMENT_NOTICE = '添付ファイルは受け取れません。必要な場合は、別の方法で送ってもらってください。';


/**
 * 管理者から参加者へ個別に送るメールの本文を生成する。
 *
 * @param content - 管理者が入力した本文
 * @param canReply - 返信を管理画面で受け取れるか
 * @returns メールの本文
 */
export function buildDirectMail(content: string, canReply: boolean): MailBody {
    const note = canReply && 'このメールに返信すると、イベントの管理者全員に届きます。添付ファイルは届きません。';
    return {
        html: mailDocument({ body: [mailText(content), note && mailNote(note)].filter(Boolean).join('') }),
        text: [content, note].filter(Boolean).join('\n\n'),
    };
}


/**
 * 参加者からのメッセージを、管理者へ転送するメールの本文を生成する。
 *
 * @param mail - 転送する内容
 * @returns メールの本文
 */
export function buildForwardedMail({ eventName, participantName, mail, threadUrl, isLast }: {
    eventName: string;
    participantName: string;
    mail: {
        title: string;
        content: string | null;
        senderEmail: string | null;
        isSenderMatched: boolean | null;
        attachmentNames: string[];
        isTruncated: boolean;
    };
    /** 管理画面の、この参加者とのやり取りのURL */
    threadUrl: string;
    /** 短時間に多くのメールが届いたため、以降の転送を止めるか */
    isLast: boolean;
}): MailBody {
    const summary = `「${eventName}」の参加者 ${participantName} さんからメッセージが届きました。`;
    const guide = '返信は、管理画面から送ってください。このメールに返信しても、参加者には届きません。';
    const warnings = [
        !mail.isSenderMatched && `【注意】${SENDER_MISMATCH_WARNING}`,
        isLast && '短時間に多くのメッセージが届いたため、転送をしばらく止めます。続きは管理画面で確認してください。',
    ].filter((warning) => warning !== false);
    const details = [
        { label: '件名', value: mail.title },
        { label: '差出人', value: mail.senderEmail ?? '不明' },
        { label: '添付', value: mail.attachmentNames.join('、') || null },
    ];
    const notes = [
        mail.isTruncated && '長いメールのため、一部だけを表示しています。',
        mail.attachmentNames.length > 0 && ATTACHMENT_NOTICE,
    ].filter((note) => note !== false);
    const content = mail.content || '（本文なし）';
    return {
        html: mailDocument({
            preheader: content.slice(0, 100),
            body: [
                mailText([summary, ...warnings].join('\n\n')),
                mailDetails(details),
                `<div style="${QUOTE_STYLE}">${mailText(content)}</div>`,
                ...notes.map((note) => mailNote(note)),
                mailText(guide),
                mailButtons([{ label: '管理画面で返信する', href: threadUrl, primary: true }]),
            ].join(''),
        }),
        text: [
            summary,
            ...warnings,
            details.filter(({ value }) => value).map(({ label, value }) => `${label}: ${value}`).join('\n'),
            `----------\n${content}\n----------`,
            ...notes,
            `${guide}\n${threadUrl}`,
        ].join('\n\n'),
    };
}
