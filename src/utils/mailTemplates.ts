// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-FileCopyrightText: 2026 Yu Yokoyama <25w6105e@shinshu-u.ac.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import { AttendanceType } from '@/db/enums';
import { buildAttendanceLink, buildEventPageLink } from '@/utils/attendance';
import { ATTENDANCE_LABELS } from '@/utils/attendanceLabels';
import {
    mailButtons,
    mailCode,
    mailDetails,
    mailDocument,
    mailHeading,
    mailLink,
    mailNote,
    mailRichText,
    mailText,
} from '@/utils/mailHtml';
import { htmlToPlainText } from '@/utils/mailText';
import { VISITOR_LIST_SHARING_NOTICE } from '@/utils/visitorListSharing';


/** メールの本文 */
export type MailBody = {
    html: string;
    text: string;
};

/** 参加者ごとのリンクの生成に用いる情報 */
type AttendeeLinkSource = {
    origin: string;
    groupId: string;
    eventId: string;
    /** 参加者ごとの秘密値（`Attendance.secret`） */
    token: string;
};

function buildLinks(source: AttendeeLinkSource) {
    const { origin, groupId, eventId, token } = source;
    return {
        attend: buildAttendanceLink({ ...source, action: 'attend' }),
        absence: buildAttendanceLink({ ...source, action: 'absence' }),
        eventPage: buildEventPageLink(source),
        // 開封確認を兼ねたロゴ画像
        logo: `${origin}/api/events/${groupId}/${eventId}/open?token=${token}`,
    };
}

/** 出欠を回答するボタンと、ボタンでは回答できない内容の案内 */
function buildAnswerSection(links: ReturnType<typeof buildLinks>): MailBody {
    return {
        html: [
            mailButtons([
                { label: '出席', href: links.attend, primary: true },
                { label: '欠席', href: links.absence },
            ]),
            mailNote('ボタンを押すと、すぐに回答が登録されます。'),
            `<p style="margin:0 0 24px;">${mailLink('遅刻・早退やコメントの入力はこちら', links.eventPage)}</p>`,
        ].join(''),
        text: [
            `出席: ${links.attend}`,
            `欠席: ${links.absence}`,
            `遅刻・早退やコメントの入力: ${links.eventPage}`,
        ].join('\n'),
    };
}


/** 招待メールの内容 */
type InvitationContent = {
    /** 管理者が入力した本文（プレーンテキスト） */
    content: string;
    /** リッチエディタで作成した本文（使用していない場合は null） */
    customHtml: string | null;
    allowVisitorListSharing: boolean;
};

function renderInvitationHtml(
    { content, customHtml, allowVisitorListSharing }: InvitationContent,
    links: ReturnType<typeof buildLinks>,
): string {
    return mailDocument({
        body: [
            customHtml ? mailRichText(customHtml) : mailText(content),
            allowVisitorListSharing && mailNote(VISITOR_LIST_SHARING_NOTICE),
            buildAnswerSection(links).html,
        ].filter(Boolean).join(''),
        logoUrl: links.logo,
    });
}

/**
 * 招待メールの本文を生成する。
 *
 * @param source - リンクの生成に用いる情報と、招待メールの内容
 * @returns メールの本文
 */
export function buildInvitationMail({ content, customHtml, allowVisitorListSharing, ...source }:
AttendeeLinkSource & InvitationContent): MailBody {
    const links = buildLinks(source);
    return {
        html: renderInvitationHtml({ content, customHtml, allowVisitorListSharing }, links),
        text: [
            customHtml ? htmlToPlainText(customHtml) : content,
            allowVisitorListSharing && VISITOR_LIST_SHARING_NOTICE,
            buildAnswerSection(links).text,
        ].filter(Boolean).join('\n\n'),
    };
}

/**
 * 招待メールのプレビュー用のHTML文書を生成する。回答用のリンクは機能しない。
 *
 * @param content - 招待メールの内容
 * @returns HTML文書
 */
export function buildInvitationPreview(content: InvitationContent): string {
    return renderInvitationHtml(content, { attend: '#', absence: '#', eventPage: '#', logo: '/logo.png' });
}


/**
 * 未回答の参加者に送るリマインドメールの本文を生成する。
 *
 * @param source - リンクの生成に用いる情報と、リマインドに記載する内容
 * @returns メールの本文
 */
export function buildReminderMail({ userName, eventName, schedule, place, deadline, message, ...source }:
AttendeeLinkSource & {
    userName: string;
    eventName: string;
    schedule: string | null;
    place: string | null;
    deadline: string | null;
    /** 管理者が追記したメッセージ */
    message?: string;
}): MailBody {
    const links = buildLinks(source);
    const answer = buildAnswerSection(links);
    const greeting = `${userName} 様`;
    const summary = `「${eventName}」の出欠のご回答がまだ確認できておりません。`;
    const request = deadline
        ? 'お手数ですが、回答期限までにご回答ください。'
        : 'お手数ですが、出欠をご回答ください。';
    const details = [
        { label: '回答期限', value: deadline },
        { label: '日時', value: schedule },
        { label: '場所', value: place },
    ];
    return {
        html: mailDocument({
            preheader: deadline ? `回答期限: ${deadline}` : summary,
            body: [
                mailText(`${greeting}\n\n${summary}\n${request}`),
                message && mailText(message),
                mailDetails(details),
                answer.html,
            ].join(''),
            logoUrl: links.logo,
        }),
        text: [
            greeting,
            `${summary}\n${request}`,
            message,
            details.filter(({ value }) => value).map(({ label, value }) => `${label}: ${value}`).join('\n'),
            answer.text,
        ].filter(Boolean).join('\n\n'),
    };
}


/**
 * 管理者から参加者に送るお知らせメールの本文を生成する。
 *
 * @param content - 管理者が入力した本文
 * @returns メールの本文
 */
export function buildAnnouncementMail(content: string): MailBody {
    return { html: mailDocument({ body: mailText(content) }), text: content };
}


/**
 * アンケートなど、参加者に回答を依頼するメールの本文を生成する。
 *
 * @param content - 依頼の内容と、回答ページへのリンク
 * @returns メールの本文
 */
export function buildSurveyMail({ userName, summary, title, description, deadline, message, note, buttonLabel, url }: {
    userName: string;
    /** 何への回答を依頼するかを伝える文 */
    summary: string;
    title: string;
    description?: string;
    deadline: string | null;
    /** 管理者が追記したメッセージ */
    message?: string;
    /** 回答の扱いなどの補足 */
    note?: string;
    buttonLabel: string;
    /** 参加者ごとの回答ページのURL */
    url: string;
}): MailBody {
    const greeting = `${userName} 様`;
    return {
        html: mailDocument({
            preheader: deadline ? `締切: ${deadline}` : summary,
            body: [
                mailText(`${greeting}\n\n${summary}`),
                message && mailText(message),
                mailHeading(title),
                description && mailText(description),
                mailDetails([{ label: '締切', value: deadline }]),
                mailButtons([{ label: buttonLabel, href: url, primary: true }]),
                note && mailNote(note),
            ].filter(Boolean).join(''),
        }),
        text: [
            greeting,
            summary,
            message,
            title,
            description,
            deadline && `締切: ${deadline}`,
            `${buttonLabel}: ${url}`,
            note,
        ].filter(Boolean).join('\n\n'),
    };
}


/**
 * 出欠の回答控えの本文を生成する。
 *
 * @param source - リンクの生成に用いる情報と、回答の内容
 * @returns メールの本文
 */
export function buildAttendanceConfirmationMail({ userName, eventName, attendance, ...source }: AttendeeLinkSource & {
    userName: string;
    eventName: string;
    attendance: AttendanceType;
}): MailBody {
    const links = buildLinks(source);
    const status = ATTENDANCE_LABELS[attendance];
    const summary = `「${eventName}」への出欠の回答を受け付けました。`;
    // 現在の回答と同じ出欠への変更は表示しない
    const changes = [
        { type: AttendanceType.PRESENCE, label: '出席に変更', href: links.attend },
        { type: AttendanceType.ABSENCE, label: '欠席に変更', href: links.absence },
    ].filter(({ type }) => type !== attendance);
    return {
        html: mailDocument({
            preheader: summary,
            body: [
                mailText(`${userName} 様`),
                mailHeading(`回答: ${status}`),
                mailText(summary),
                mailNote('回答を変更する場合は、次のボタンを押してください。すぐに変更が登録されます。'),
                mailButtons(changes),
                `<p style="margin:0 0 24px;">${mailLink('遅刻・早退やコメントの入力はこちら', links.eventPage)}</p>`,
            ].join(''),
        }),
        text: [
            `${userName} 様`,
            `${summary}\n回答: ${status}`,
            [
                ...changes.map(({ label, href }) => `${label}: ${href}`),
                `遅刻・早退やコメントの入力: ${links.eventPage}`,
            ].join('\n'),
        ].join('\n\n'),
    };
}


/**
 * ログイン用のリンクと確認コードを記載したメールの本文を生成する。
 *
 * @param content - ログイン用のリンクと確認コード
 * @returns メールの本文
 */
export function buildLoginMail({ verifyUrl, code }: { verifyUrl: string; code: string }): MailBody {
    const expiry = 'リンクと確認コードの有効期限は5分間です。';
    const disclaimer = 'このメールに心当たりがない場合は、破棄してください。';
    return {
        html: mailDocument({
            preheader: expiry,
            body: [
                mailHeading('Tap\'n出欠にログイン'),
                mailText('次のボタンを押すと、メールアドレスの認証が完了し、ログインできます。'),
                mailButtons([{ label: 'ログインする', href: verifyUrl, primary: true }]),
                mailText('または、ログイン画面で次の確認コードを入力してください。'),
                mailCode(code),
                mailNote(`${expiry}${disclaimer}`),
            ].join(''),
        }),
        text: [
            '次のリンクを開くと、メールアドレスの認証が完了し、Tap\'n出欠にログインできます。',
            verifyUrl,
            '',
            `または、ログイン画面で確認コード「${code}」を入力してください。`,
            '',
            expiry,
            disclaimer,
        ].join('\n'),
    };
}


/**
 * メールアドレスの変更を確認するメール（変更後のアドレス宛）の本文を生成する。
 *
 * @param code - 確認コード
 * @returns メールの本文
 */
export function buildEmailChangeMail({ code }: { code: string }): MailBody {
    const instruction = '設定画面で次の確認コードを入力すると、Tap\'n出欠のメールアドレスがこのアドレスに変更されます。';
    const note = '確認コードの有効期限は5分間です。このメールに心当たりがない場合は、確認コードを誰にも伝えずに破棄してください。';
    return {
        html: mailDocument({
            body: [
                mailHeading('メールアドレスの変更'),
                mailText(instruction),
                mailCode(code),
                mailNote(note),
            ].join(''),
        }),
        text: [instruction, '', code, '', note].join('\n'),
    };
}


/**
 * メールアドレスが変更されたことを知らせるメール（変更前のアドレス宛）の本文を生成する。
 *
 * @returns メールの本文
 */
export function buildEmailChangedMail(): MailBody {
    const content = 'Tap\'n出欠に登録されているメールアドレスが、このアドレスから別のアドレスに変更されました。';
    const note = '心当たりがない場合は、第三者がアカウントを操作したおそれがあります。サービスの運営者にご連絡ください。';
    return {
        html: mailDocument({
            body: [mailHeading('メールアドレスを変更しました'), mailText(content), mailNote(note)].join(''),
        }),
        text: [content, '', note].join('\n'),
    };
}
