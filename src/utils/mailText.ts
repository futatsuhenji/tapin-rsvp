// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

const HTML_ENTITIES: Record<string, string> = {
    '&amp;': '&',
    '&lt;': '<',
    '&gt;': '>',
    '&quot;': '"',
    '&#39;': '\'',
    '&nbsp;': ' ',
};


/**
 * メール本文用のHTMLをプレーンテキストに変換する。
 *
 * リッチエディタが出力するブロック要素（段落・見出し・リスト等）の区切りを改行として保持し、
 * 基本的なHTMLエンティティをデコードする。
 *
 * @param html - 変換するHTML
 * @returns プレーンテキスト
 */
export function htmlToPlainText(html: string): string {
    return html
        .replaceAll(/<br\s*\/?>/gi, '\n')
        .replaceAll(/<hr\s*\/?>/gi, '\n----------\n')
        .replaceAll(/<li[^>]*>/gi, '・')
        .replaceAll(/<\/p>\s*<\/li>/gi, '</li>')
        .replaceAll(/<\/(?:p|h[1-6]|li|blockquote|pre|ul|ol)>/gi, '\n')
        // eslint-disable-next-line sonarjs/super-linear-regex
        .replaceAll(/<[^>]+>/g, '')
        .replaceAll(/&(?:amp|lt|gt|quot|#39|nbsp);/g, (entity) => HTML_ENTITIES[entity] ?? entity)
        .replaceAll(/\n{3,}/g, '\n\n')
        .trim();
}
