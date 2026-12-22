// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import { cn } from '@/lib/utils';

/** 見出し行付きの表（幅が足りない場合は横にスクロールできる） */
export function Table({ headers, className, tableClassName, children }: {
    headers: ReadonlyArray<string>;
    className?: string;
    tableClassName?: string;
    /** 表の本体の行（`tr` 要素） */
    children: React.ReactNode;
}) {
    return (
        <div className={cn('overflow-x-auto rounded-md border border-gray-200', className)}>
            <table className={cn('w-full divide-y divide-gray-200 text-sm', tableClassName)}>
                <thead className="bg-gray-50">
                    <tr>
                        {headers.map((header) => (
                            <th key={header} className="px-4 py-3 text-left font-medium text-gray-700">{header}</th>
                        ))}
                    </tr>
                </thead>
                <tbody className="divide-y divide-gray-200 bg-white">{children}</tbody>
            </table>
        </div>
    );
}
