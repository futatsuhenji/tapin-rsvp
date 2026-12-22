// SPDX-FileCopyrightText: 2026 iise2xqyz <iise2xqyz@gmail.com>
// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useEffect, useRef, useState } from 'react';
import { EditorContent } from '@tiptap/react';
import { Bold, Image as ImageIcon, Italic, Link2, List, ListOrdered, Minus, Underline } from 'lucide-react';

import { IconButton } from '@/components/iconButton';
import ImageUrlDialog from '@/components/imageUrlDialog';
import LinkDialog from '@/components/linkDialog';
import MailPreview from '@/components/mailPreview';
import { Button } from '@/components/ui/button';
import { insertImage, sanitizeMailHtml, setLink, useRichMailEditor } from '@/hooks/useRichMailEditor';
import { cn } from '@/lib/utils';

import type { Editor, JSONContent } from '@tiptap/react';


type Properties = {
    initialJson: JSONContent | null;
    /** 内容が変化するたびに（初期化時を含む）最新の内容を通知する */
    onChange: (payload: { json: JSONContent; html: string }) => void;
    /** 本文から、実際に送信されるメールのHTML文書を生成する */
    renderPreview: (html: string) => string;
    /** 閲覧専用（プレビューのみを表示する） */
    readOnly?: boolean;
};

export default function RichMailEditor({ initialJson, onChange, renderPreview, readOnly = false }: Properties) {
    const [isPreviewing, setIsPreviewing] = useState(false);
    const editor = useRichMailEditor(initialJson, !readOnly);

    // コールバックの再生成でエディタの購読をやり直さないよう、最新のコールバックを ref で保持する
    const onChangeReference = useRef(onChange);
    useEffect(() => {
        onChangeReference.current = onChange;
    }, [onChange]);

    // 親コンポーネントへ内容を同期する
    useEffect(() => {
        if (!editor) return;
        const notify = () => onChangeReference.current({
            json: editor.getJSON(),
            html: sanitizeMailHtml(editor.getHTML()),
        });
        notify();
        editor.on('update', notify);
        return () => {
            editor.off('update', notify);
        };
    }, [editor]);

    // 送信後などに閲覧専用へ切り替わった場合も、エディタの編集可否を追従させる
    useEffect(() => {
        if (editor && editor.isEditable === readOnly) editor.setEditable(!readOnly, false);
    }, [editor, readOnly]);

    if (!editor) return <p className="text-sm text-gray-600">エディタを準備しています…</p>;

    const showsPreview = readOnly || isPreviewing;
    return (
        <div>
            <div className="mb-1 flex items-end justify-between gap-3">
                <span className="text-sm font-medium text-gray-700">メール本文</span>
                {!readOnly && (
                    <div className="flex gap-1">
                        {[{ label: '編集', preview: false }, { label: 'プレビュー', preview: true }].map((item) => (
                            <Button
                                key={item.label}
                                variant="ghost"
                                size="xs"
                                aria-pressed={isPreviewing === item.preview}
                                onClick={() => setIsPreviewing(item.preview)}
                                className="aria-pressed:bg-blue-100 aria-pressed:text-blue-700"
                            >
                                {item.label}
                            </Button>
                        ))}
                    </div>
                )}
            </div>
            <div
                className={cn(
                    'overflow-hidden rounded-md border border-gray-300 bg-white shadow-sm',
                    !showsPreview && 'focus-within:border-blue-500 focus-within:ring-1 focus-within:ring-blue-500',
                )}
            >
                {showsPreview ? (
                    <MailPreview html={renderPreview(sanitizeMailHtml(editor.getHTML()))} />
                ) : (
                    <>
                        <Toolbar editor={editor} />
                        <EditorContent editor={editor} />
                    </>
                )}
            </div>
            {!showsPreview && (
                <p className="mt-1 text-xs text-gray-500">出席・欠席の回答ボタンは、本文の下に自動で追加されます。</p>
            )}
        </div>
    );
}


const TEXT_COLORS = [
    { name: 'グレー', value: '#64748b' },
    { name: '赤', value: '#ef4444' },
    { name: '橙', value: '#f97316' },
    { name: '黄', value: '#eab308' },
    { name: '緑', value: '#22c55e' },
    { name: '青', value: '#3b82f6' },
    { name: '紫', value: '#a855f7' },
] as const;

/** 本文の標準の文字色 */
const DEFAULT_COLOR = '#111827';

const HEADING_LEVELS = [1, 2, 3] as const;

function Divider() {
    return <span aria-hidden="true" className="mx-1 hidden h-5 w-px bg-gray-300 sm:block" />;
}

function Toolbar({ editor }: { editor: Editor }) {
    const [dialog, setDialog] = useState<'image' | 'link' | null>(null);

    const headingLevel = HEADING_LEVELS.find((level) => editor.isActive('heading', { level }));
    const color = editor.getAttributes('textStyle').color as string | undefined;

    const changeBlock = (value: string) => {
        const level = HEADING_LEVELS.find((item) => item === Number(value));
        if (level) editor.chain().focus().setHeading({ level }).run();
        else editor.chain().focus().setParagraph().run();
    };

    return (
        <div
            role="group"
            aria-label="本文の書式"
            className="flex flex-wrap items-center gap-1 border-b border-gray-200 bg-gray-50 p-1.5"
        >
            <select
                aria-label="文字の種類"
                value={headingLevel ?? ''}
                onChange={(event) => changeBlock(event.target.value)}
                className="h-9 rounded-md border border-gray-300 bg-white px-2 text-sm text-gray-700"
            >
                <option value="">本文</option>
                <option value="1">見出し（大）</option>
                <option value="2">見出し（中）</option>
                <option value="3">見出し（小）</option>
            </select>
            <IconButton label="太字" active={editor.isActive('bold')} onClick={() => editor.chain().focus().toggleBold().run()}>
                <Bold className="h-4 w-4" />
            </IconButton>
            <IconButton label="斜体" active={editor.isActive('italic')} onClick={() => editor.chain().focus().toggleItalic().run()}>
                <Italic className="h-4 w-4" />
            </IconButton>
            <IconButton label="下線" active={editor.isActive('underline')} onClick={() => editor.chain().focus().toggleUnderline().run()}>
                <Underline className="h-4 w-4" />
            </IconButton>

            <Divider />

            <div role="group" aria-label="文字色" className="flex flex-wrap items-center gap-1">
                <ColorButton
                    name="標準"
                    value={DEFAULT_COLOR}
                    active={!color}
                    onClick={() => editor.chain().focus().unsetColor().run()}
                />
                {TEXT_COLORS.map(({ name, value }) => (
                    <ColorButton
                        key={value}
                        name={name}
                        value={value}
                        active={color?.toLowerCase() === value}
                        onClick={() => editor.chain().focus().setColor(value).run()}
                    />
                ))}
                <input
                    type="color"
                    value={color ?? DEFAULT_COLOR}
                    // 色の選択中に選択画面が閉じないよう、エディタへフォーカスを移さない
                    onChange={(event) => editor.chain().setColor(event.target.value).run()}
                    className="h-8 w-9 cursor-pointer rounded border border-gray-300 bg-white p-1"
                    title="その他の色"
                    aria-label="その他の文字色"
                />
            </div>

            <Divider />

            <IconButton label="箇条書き" active={editor.isActive('bulletList')} onClick={() => editor.chain().focus().toggleBulletList().run()}>
                <List className="h-4 w-4" />
            </IconButton>
            <IconButton label="番号付きリスト" active={editor.isActive('orderedList')} onClick={() => editor.chain().focus().toggleOrderedList().run()}>
                <ListOrdered className="h-4 w-4" />
            </IconButton>

            <Divider />

            <IconButton label="リンク" active={editor.isActive('link')} onClick={() => setDialog('link')}>
                <Link2 className="h-4 w-4" />
            </IconButton>
            <IconButton label="画像" onClick={() => setDialog('image')}>
                <ImageIcon className="h-4 w-4" />
            </IconButton>
            <IconButton label="区切り線" onClick={() => editor.chain().focus().setHorizontalRule().run()}>
                <Minus className="h-4 w-4" />
            </IconButton>

            {dialog === 'image' && (
                <ImageUrlDialog
                    onCancel={() => setDialog(null)}
                    onConfirm={(url, alt) => {
                        const error = insertImage(editor, url, alt);
                        if (!error) setDialog(null);
                        return error;
                    }}
                />
            )}
            {dialog === 'link' && (
                <LinkDialog
                    initialUrl={(editor.getAttributes('link').href as string | undefined) ?? ''}
                    onCancel={() => setDialog(null)}
                    onConfirm={(url) => {
                        const error = setLink(editor, url);
                        if (!error) setDialog(null);
                        return error;
                    }}
                    onRemove={() => {
                        editor.chain().focus().extendMarkRange('link').unsetLink().run();
                        setDialog(null);
                    }}
                />
            )}
        </div>
    );
}

function ColorButton({ name, value, active, onClick }: {
    name: string;
    value: string;
    active: boolean;
    onClick: () => void;
}) {
    return (
        <button
            type="button"
            title={name}
            aria-label={`文字色: ${name}`}
            aria-pressed={active}
            onClick={onClick}
            className={cn(
                'h-6 w-6 rounded border border-white outline-none focus-visible:ring-2 focus-visible:ring-blue-300',
                active ? 'ring-2 ring-gray-900' : 'hover:ring-2 hover:ring-gray-300',
            )}
            style={{ backgroundColor: value }}
        />
    );
}
