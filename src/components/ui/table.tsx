// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import { cn } from '@/lib/utils';

/** 見出し行付きの表（狭い画面では見出し行を隠し、1行を1つのまとまりとして縦に並べる） */
export function Table({ headers, className, children }: {
    headers: ReadonlyArray<string>;
    className?: string;
    /** 表の本体の行（`TableRow`） */
    children: React.ReactNode;
}) {
    return (
        <table className={cn('block w-full text-sm md:table', className)}>
            <thead className="hidden md:table-header-group">
                <tr className="border-b border-input">
                    {headers.map((header) => (
                        <th
                            key={header}
                            scope="col"
                            className="px-3 py-2 text-left text-xs font-bold whitespace-nowrap text-muted-foreground first:pl-0 last:pr-0"
                        >
                            {header}
                        </th>
                    ))}
                </tr>
            </thead>
            <tbody className="block divide-y md:table-row-group">{children}</tbody>
        </table>
    );
}

export function TableRow({ className, ...properties }: React.ComponentProps<'tr'>) {
    return <tr className={cn('block py-4 md:table-row md:py-0', className)} {...properties} />;
}

export function TableCell({ label, className, children, ...properties }: React.ComponentProps<'td'> & {
    /** 狭い画面で値の前に表示する項目名 */
    label?: string;
}) {
    return (
        <td
            className={cn(
                'flex gap-3 py-1 align-top md:table-cell md:px-3 md:py-3 md:first:pl-0 md:last:pr-0',
                className,
            )}
            {...properties}
        >
            {label && <span className="w-20 shrink-0 text-xs leading-5 text-muted-foreground md:hidden">{label}</span>}
            <div className="min-w-0">{children}</div>
        </td>
    );
}
