/* eslint-disable unicorn/no-this-outside-of-class -- Tiptap の拡張は this 経由でエディタにアクセスする */
// SPDX-FileCopyrightText: 2026 iise2xqyz <iise2xqyz@gmail.com>
// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useEffect, useMemo, useState, useCallback } from 'react';
import DOMPurify from 'isomorphic-dompurify';
import { useEditor, JSONContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Link from '@tiptap/extension-link';
import Image from '@tiptap/extension-image';
import HorizontalRule from '@tiptap/extension-horizontal-rule';
import { TextStyle } from '@tiptap/extension-text-style';
import Color from '@tiptap/extension-color';
import HardBreak from '@tiptap/extension-hard-break';
import { Extension } from '@tiptap/core';


const EnterAsHardBreak = Extension.create({
    name: 'enterAsHardBreak',
    addKeyboardShortcuts() {
        return {
            Enter: () => {
                const view = this.editor.view;
                const isComposing =
                    view !== undefined &&
                    'composing' in view &&
                    Boolean((view as { composing?: boolean }).composing);

                if (isComposing) return false;
                return this.editor.commands.setHardBreak();
            },
            'Shift-Enter': () => this.editor.commands.splitBlock(),
        };
    },
});

function isSafeImgUrl(url: string): boolean {
    try {
        const u = new URL(url);
        if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;
        const path = u.pathname.toLowerCase();
        return /\.(png|jpe?g|webp|gif|svg)$/.test(path);
    } catch {
        return false;
    }
}

function isSafeHttpUrl(url: string): boolean {
    try {
        const u = new URL(url);
        return u.protocol === 'http:' || u.protocol === 'https:';
    } catch {
        return false;
    }
}

/** 空のエディタ内容（空のテキストノードはスキーマ上不正なため含めない） */
const EMPTY_DOCUMENT: JSONContent = { type: 'doc', content: [{ type: 'paragraph' }] };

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
        ALLOWED_ATTR: ['href', 'target', 'rel', 'src', 'alt', 'style'],
    });
}

/**
 * プレーンテキストをエディタの内容（JSON）に変換する。改行は改行（hardBreak）として保持する。
 *
 * @param text - 変換するプレーンテキスト
 * @returns エディタの内容
 */
export function plainTextToDocument(text: string): JSONContent {
    if (!text) return EMPTY_DOCUMENT;
    const lines = text.replaceAll('\r\n', '\n').split('\n');
    const content: JSONContent[] = [];
    for (const [index, line] of lines.entries()) {
        if (index > 0) content.push({ type: 'hardBreak' });
        if (line) content.push({ type: 'text', text: line });
    }
    return { type: 'doc', content: [{ type: 'paragraph', content }] };
}

export function useRichMailEditor(initialJson?: JSONContent | null, options?: { editable?: boolean }) {
    const [currentColor, setCurrentColor] = useState('#000000');
    const [blockType, setBlockType] = useState<'p' | 'h1' | 'h2' | 'h3'>('p');
    const [editorTick, setEditorTick] = useState(0);

    const editor = useEditor({
        immediatelyRender: false,
        editable: options?.editable ?? true,
        extensions: [
            StarterKit.configure({
                heading: { levels: [1, 2, 3] },
                hardBreak: false,
                // 以下は個別に設定を与えて登録するため、StarterKit側では無効化する（重複登録の防止）
                link: false,
                horizontalRule: false,
            }),
            HardBreak.configure({ keepMarks: true }),
            EnterAsHardBreak,
            Link.configure({
                openOnClick: false,
                autolink: true,
                linkOnPaste: true,
            }),
            Image.configure({ inline: false, allowBase64: false }),
            HorizontalRule,
            TextStyle,
            Color,
        ],
        content: initialJson ?? EMPTY_DOCUMENT,
        editorProps: {
            attributes: {
                class: 'tiptap min-h-[260px] rounded border border-slate-300 p-3 focus:outline-none',
            },
        },
    });

    const rawHtml = editor?.getHTML() ?? '';
    const sanitizedHtml = useMemo(() => sanitizeMailHtml(rawHtml), [rawHtml]);

    // blockType 同期
    useEffect(() => {
        if (!editor) return;

        const sync = () => {
            if (editor.isActive('heading', { level: 1 })) setBlockType('h1');
            else if (editor.isActive('heading', { level: 2 })) setBlockType('h2');
            else if (editor.isActive('heading', { level: 3 })) setBlockType('h3');
            else setBlockType('p');
        };

        sync();
        editor.on('selectionUpdate', sync);
        editor.on('transaction', sync);
        return () => {
            editor.off('selectionUpdate', sync);
            editor.off('transaction', sync);
        };
    }, [editor]);

    // color 同期
    useEffect(() => {
        if (!editor) return;

        const sync = () => {
            const c = editor.getAttributes('textStyle')?.color;
            setCurrentColor(c && typeof c === 'string' ? c : '#000000');
        };

        sync();
        editor.on('selectionUpdate', sync);
        editor.on('transaction', sync);
        return () => {
            editor.off('selectionUpdate', sync);
            editor.off('transaction', sync);
        };
    }, [editor]);

    useEffect(() => {
        if (!editor) return;

        const bump = () => setEditorTick((x) => x + 1);

        editor.on('transaction', bump);
        editor.on('selectionUpdate', bump);

        return () => {
            editor.off('transaction', bump);
            editor.off('selectionUpdate', bump);
        };
    }, [editor]);


    const insertImage = useCallback(
        (url: string, alt?: string) => {
            if (!editor) return { ok: false as const, reason: 'no-editor' as const };
            const u = url.trim();
            if (!isSafeImgUrl(u)) return { ok: false as const, reason: 'invalid-url' as const };

            editor.chain().focus().setImage({ src: u, alt: alt?.trim() || undefined }).run();
            return { ok: true as const };
        },
        [editor],
    );

    const toggleLink = useCallback((linkUrl: string) => {
        if (!editor) return;
        const trimmed = linkUrl.trim();
        if (trimmed === '') {
            editor.chain().focus().extendMarkRange('link').unsetLink().run();
            return;
        }
        if (!isSafeHttpUrl(trimmed)) {
            alert('リンクURLが不正です（http/https のURLを入力してください）');
            console.log('Invalid link URL:', trimmed);
            return;
        }
        editor.chain().focus().extendMarkRange('link').setLink({
            href: trimmed,
            target: '_blank',
            rel: 'noopener noreferrer',
        }).run();
    }, [editor]);

    const copyJson = useCallback(async () => {
        if (!editor) return;
        await navigator.clipboard.writeText(JSON.stringify(editor.getJSON(), null, 2));
        alert('JSONをクリップボードにコピーしました');
    }, [editor]);

    const pasteJson = useCallback(() => {
        if (!editor) return;
        const jsonString = globalThis.prompt('貼り付けるTiptap JSONを入力してください（全体を貼り付け）');
        if (!jsonString) return;
        try {
            editor.commands.setContent(JSON.parse(jsonString) as JSONContent);
            alert('JSONから復元しました');
        } catch {
            alert('JSONの形式が不正です');
        }
    }, [editor]);

    return {
        editor,
        sanitizedHtml,
        currentColor,
        setCurrentColor,
        blockType,
        setBlockType,
        imageUrlActions: { insertImage, copyJson, pasteJson },
        linkActions: { toggleLink, copyJson, pasteJson },
        editorTick,
    };
}
