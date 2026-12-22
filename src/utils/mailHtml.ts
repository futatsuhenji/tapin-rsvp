// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-FileCopyrightText: 2026 iise2xqyz <iise2xqyz@gmail.com>
// SPDX-License-Identifier: AGPL-3.0-only

// メールクライアントでは `<style>` やflexboxが使えないことがあるため、
// 装飾はインラインスタイル、横並びの配置は `table` 要素で行う。

const FONT_FAMILY = [
    '-apple-system',
    'BlinkMacSystemFont',
    '\'Hiragino Sans\'',
    '\'Hiragino Kaku Gothic ProN\'',
    '\'Noto Sans JP\'',
    'Meiryo',
    'sans-serif',
].join(',');

const COLORS = {
    text: '#111827',
    muted: '#4b5563',
    border: '#d1d5db',
    primary: '#2563eb',
} as const;

const TABLE_ATTRIBUTES = 'role="presentation" cellpadding="0" cellspacing="0" border="0"';


/**
 * HTMLの特殊文字をエスケープする。
 *
 * @param text - エスケープする文字列
 * @returns エスケープ済みの文字列
 */
export function escapeHtml(text: string): string {
    return text
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll('\'', '&#39;');
}


/**
 * プレーンテキストを段落に変換する。空行で段落を区切り、段落内の改行は保持する。
 *
 * @param text - プレーンテキスト
 * @returns HTML
 */
export function mailText(text: string): string {
    return text
        .replaceAll('\r\n', '\n')
        .split(/\n{2,}/)
        .filter((paragraph) => paragraph.trim())
        .map((paragraph) => `<p style="margin:0 0 16px;">${escapeHtml(paragraph).replaceAll('\n', '<br>')}</p>`)
        .join('');
}


/**
 * 補足の文を生成する。
 *
 * @param text - プレーンテキスト
 * @returns HTML
 */
export function mailNote(text: string): string {
    return `<p style="margin:0 0 16px;font-size:13px;color:${COLORS.muted};">${escapeHtml(text)}</p>`;
}


/**
 * メールの要点を伝える見出しを生成する。
 *
 * @param text - 見出し
 * @returns HTML
 */
export function mailHeading(text: string): string {
    return `<h1 style="margin:0 0 16px;font-size:20px;line-height:1.5;font-weight:700;">${escapeHtml(text)}</h1>`;
}


/**
 * 本文中のリンクを生成する。
 *
 * @param label - リンクの文字列
 * @param href - リンク先
 * @returns HTML
 */
export function mailLink(label: string, href: string): string {
    return `<a href="${escapeHtml(href)}" style="color:${COLORS.primary};">${escapeHtml(label)}</a>`;
}


/**
 * 日時や場所など、項目名と値の一覧を生成する。
 *
 * @param items - 項目（値がないものは表示しない）
 * @returns HTML
 */
export function mailDetails(items: ReadonlyArray<{ label: string; value: string | null }>): string {
    const rows = items
        .filter((item) => item.value)
        .map(({ label, value }) => `
            <tr>
                <td valign="top" style="padding:4px 16px 4px 0;white-space:nowrap;color:${COLORS.muted};">${escapeHtml(label)}</td>
                <td valign="top" style="padding:4px 0;">${escapeHtml(value ?? '')}</td>
            </tr>`);
    if (rows.length === 0) return '';
    return `<table ${TABLE_ATTRIBUTES} style="margin:0 0 16px;font-size:15px;line-height:1.6;">${rows.join('')}</table>`;
}


/** メールに配置するボタン */
export type MailButton = {
    label: string;
    href: string;
    /** 主要な操作（塗りつぶして表示する） */
    primary?: boolean;
};

/**
 * 同じ幅で横に並ぶボタンを生成する。文字だけでなく、ボタン全体を押せる。
 *
 * @param buttons - ボタン
 * @returns HTML
 */
export function mailButtons(buttons: ReadonlyArray<MailButton>): string {
    const cells = buttons.map(({ label, href, primary }) => {
        const background = primary ? COLORS.primary : '#ffffff';
        const border = primary ? COLORS.primary : COLORS.border;
        const color = primary ? '#ffffff' : COLORS.text;
        return `
            <td width="${buttons.length > 1 ? Math.floor(96 / buttons.length) : 100}%" align="center" bgcolor="${background}"
                style="border:1px solid ${border};border-radius:6px;mso-padding-alt:12px 16px;">
                <a href="${escapeHtml(href)}" target="_blank"
                    style="display:block;padding:12px 16px;color:${color};font-size:16px;line-height:1.5;font-weight:700;text-decoration:none;">${escapeHtml(label)}</a>
            </td>`;
    });
    return `
        <table ${TABLE_ATTRIBUTES} width="100%"
            style="max-width:${buttons.length * 200}px;margin:8px 0 16px;border-collapse:separate;">
            <tr>${cells.join('<td width="4%" style="font-size:0;">&nbsp;</td>')}</tr>
        </table>`;
}


/**
 * ログイン用の確認コードを生成する。
 *
 * @param code - 確認コード
 * @returns HTML
 */
export function mailCode(code: string): string {
    return `<p style="margin:0 0 16px;font-size:30px;line-height:1.4;font-weight:700;letter-spacing:6px;">${escapeHtml(code)}</p>`;
}


/**
 * メール全体のHTML文書を生成する。
 *
 * @param content - メールの内容
 * @returns HTML文書
 */
export function mailDocument({ preheader, body, logoUrl }: {
    /** 受信一覧で件名に続けて表示される文 */
    preheader?: string;
    /** 本文のHTML */
    body: string;
    /** 末尾に表示するロゴ画像のURL（開封確認を兼ねる） */
    logoUrl?: string;
}): string {
    const hiddenPreheader = preheader
        ? `<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;">${escapeHtml(preheader)}</div>`
        : '';
    const signature = logoUrl
        ? `<img src="${escapeHtml(logoUrl)}" alt="Tap&#39;n出欠" width="112" style="display:block;width:112px;height:auto;border:0;">`
        : 'Tap&#39;n出欠';
    return `<!DOCTYPE html>
<html lang="ja">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <meta name="color-scheme" content="light">
    <meta name="supported-color-schemes" content="light">
</head>
<body style="margin:0;padding:0;background-color:#ffffff;">
    ${hiddenPreheader}
    <table ${TABLE_ATTRIBUTES} width="100%" bgcolor="#ffffff">
        <tr>
            <td align="center" style="padding:24px 20px;">
                <table ${TABLE_ATTRIBUTES} width="100%" style="max-width:560px;">
                    <tr>
                        <td align="left" style="font-family:${FONT_FAMILY};font-size:15px;line-height:1.8;color:${COLORS.text};overflow-wrap:anywhere;">
                            ${body}
                        </td>
                    </tr>
                    <tr>
                        <td align="left" style="padding-top:16px;border-top:1px solid ${COLORS.border};font-family:${FONT_FAMILY};font-size:13px;color:${COLORS.muted};">
                            ${signature}
                        </td>
                    </tr>
                </table>
            </td>
        </tr>
    </table>
</body>
</html>`;
}
