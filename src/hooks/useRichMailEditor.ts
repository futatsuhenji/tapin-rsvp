// SPDX-FileCopyrightText: 2026 iise2xqyz <iise2xqyz@gmail.com>
// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import DOMPurify from 'isomorphic-dompurify';
import { useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Link from '@tiptap/extension-link';
import Image from '@tiptap/extension-image';
import { TextStyle } from '@tiptap/extension-text-style';
import Color from '@tiptap/extension-color';

import type { Editor, JSONContent } from '@tiptap/react';


/** 空のエディタ内容（空のテキストノードはスキーマ上不正なため含めない） */
const EMPTY_DOCUMENT: JSONContent = { type: 'doc', content: [{ type: 'paragraph' }] };

function parseHttpUrl(url: string): URL | null {
    try {
        const parsed = new URL(url);
        return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed : null;
    } catch {
        return null;
    }
}

/**
 * エディタが出力したHTMLを、メール本文として許可するタグ・属性のみに絞り込む。
 *
 * @param html - エディタが出力したHTML
 * @returns サニタイズ済みのHTML
 */
export function sanitizeMailHtml(html: string): string {
    return DOMPurify.sanitize(html, {
        ALLOWED_TAGS: [
            'p', 'br', 'strong', 'em', 'u', 's', 'a', 'img', 'hr',
            'ul', 'ol', 'li', 'span', 'h1', 'h2', 'h3',
            'blockquote', 'code', 'pre',
        ],
        ALLOWED_ATTR: ['href', 'target', 'rel', 'src', 'alt', 'style', 'start'],
    });
}

/**
 * プレーンテキストをエディタの内容（JSON）に変換する。1行を1つの段落とする。
 *
 * @param text - 変換するプレーンテキスト
 * @returns エディタの内容
 */
export function plainTextToDocument(text: string): JSONContent {
    if (!text) return EMPTY_DOCUMENT;
    return {
        type: 'doc',
        content: text.replaceAll('\r\n', '\n').split('\n').map((line) => (
            line ? { type: 'paragraph', content: [{ type: 'text', text: line }] } : { type: 'paragraph' }
        )),
    };
}

/**
 * 画像を挿入する。
 *
 * @param editor - エディタ
 * @param url - 画像のURL
 * @param alt - 代替テキスト
 * @returns 挿入できない理由（挿入した場合は null）
 */
export function insertImage(editor: Editor, url: string, alt: string): string | null {
    const parsed = parseHttpUrl(url.trim());
    if (!parsed) return 'URLは https:// から入力してください';
    // SVG・WebPは、表示できないメールクライアントがあるため受け付けない
    if (!/\.(?:png|jpe?g|gif)$/i.test(parsed.pathname)) {
        return 'PNG・JPEG・GIF形式の画像のURL（末尾が .png / .jpg / .gif）を入力してください';
    }
    editor.chain().focus().setImage({ src: parsed.href, alt: alt.trim() }).run();
    return null;
}

/**
 * 選択範囲にリンクを設定する。文字を選択していない場合は、URLをリンクとして挿入する。
 *
 * @param editor - エディタ
 * @param url - リンク先のURL
 * @returns 設定できない理由（設定した場合は null）
 */
export function setLink(editor: Editor, url: string): string | null {
    const href = parseHttpUrl(url.trim())?.href;
    if (!href) return 'URLは https:// から入力してください';
    const attributes = { href, target: '_blank', rel: 'noopener noreferrer' };
    if (editor.state.selection.empty && !editor.isActive('link')) {
        editor.chain().focus()
            .insertContent({ type: 'text', text: url.trim(), marks: [{ type: 'link', attrs: attributes }] })
            .run();
    } else {
        editor.chain().focus().extendMarkRange('link').setLink(attributes).run();
    }
    return null;
}

/**
 * メール本文を書式付きで編集するエディタを初期化する。
 *
 * @param initialJson - 初期内容
 * @param editable - 編集できるかどうか
 * @returns エディタ（初期化中は null）
 */
export function useRichMailEditor(initialJson: JSONContent | null, editable: boolean): Editor | null {
    return useEditor({
        immediatelyRender: false,
        // 選択範囲の書式をツールバーに反映する
        shouldRerenderOnTransaction: true,
        editable,
        extensions: [
            StarterKit.configure({
                heading: { levels: [1, 2, 3] },
                link: false, // 個別に設定を与えて登録する
            }),
            Link.configure({ openOnClick: false, autolink: true, linkOnPaste: true }),
            Image.configure({ inline: false, allowBase64: false }),
            TextStyle,
            Color,
        ],
        content: initialJson ?? EMPTY_DOCUMENT,
        editorProps: {
            attributes: {
                'class': 'tiptap min-h-[260px] p-4 focus:outline-none',
                'role': 'textbox',
                'aria-multiline': 'true',
                'aria-label': 'メール本文',
            },
        },
    });
}
