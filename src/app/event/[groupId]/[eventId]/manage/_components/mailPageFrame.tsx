// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

/** メールの作成・送信ページの共通の枠 */
export default function MailPageFrame({ title, children }: { title: string; children: React.ReactNode }) {
    return (
        <div className="mx-auto min-h-screen max-w-[1200px] px-4 py-10 sm:px-10 sm:py-22">
            <div className="mx-auto min-h-[70vh] max-w-5xl bg-white p-4 sm:p-8 shadow-md">
                <h1 className="mb-6 text-2xl">{title}</h1>
                {children}
            </div>
        </div>
    );
}
