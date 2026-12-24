// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { Checkbox, Input } from '@/components/ui/form';

/** 追加情報として取り込む列（列番号は0始まり） */
export type DetailColumnDraft = { index: number; label: string };

/** 取り込む列として選べるCSVの列 */
type CsvColumn = {
    index: number;
    /** 見出し（見出しがない場合は空） */
    header: string;
    /** 最初に現れる値 */
    sample: string;
};

/** CSVの行から、列の見出しと値の例を読み取る（すべて空の列は除く） */
export function readCsvDetailColumns(rows: readonly string[][], hasHeader: boolean): CsvColumn[] {
    const dataRows = hasHeader ? rows.slice(1) : rows;
    let columnCount = 0;
    for (const row of rows) columnCount = Math.max(columnCount, row.length);
    return Array.from({ length: columnCount }, (_, index) => ({
        index,
        header: hasHeader ? (rows[0][index] ?? '').trim() : '',
        sample: dataRows.find((row) => row[index]?.trim())?.[index].trim() ?? '',
    })).filter(({ sample }) => sample !== '');
}

/** CSVの列のうち、追加情報として取り込むものと、その項目名の選択 */
export default function CsvDetailColumns({ columns, selected, onChange }: {
    columns: readonly CsvColumn[];
    selected: readonly DetailColumnDraft[];
    onChange: (selected: DetailColumnDraft[]) => void;
}) {
    return (
        <fieldset className="mt-4">
            <legend className="mb-1.5 text-sm font-bold">追加情報として取り込む列</legend>
            <ul className="space-y-2">
                {columns.map(({ index, header, sample }) => {
                    const column = selected.find((item) => item.index === index);
                    const name = header || `${index + 1}列目`;
                    return (
                        <li key={index} className="grid items-center gap-x-4 gap-y-1 sm:min-h-11 sm:grid-cols-2">
                            <Checkbox
                                checked={column !== undefined}
                                onChange={(event) => onChange(
                                    event.target.checked
                                        ? [...selected, { index, label: header }].toSorted((a, b) => a.index - b.index)
                                        : selected.filter((item) => item.index !== index),
                                )}
                            >
                                <span className="line-clamp-1 wrap-anywhere">
                                    {name}
                                    <span className="text-muted-foreground">（例: {sample}）</span>
                                </span>
                            </Checkbox>
                            {column && (
                                <Input
                                    aria-label={`${name}の項目名`}
                                    value={column.label}
                                    onChange={(event) => onChange(selected.map((item) => (
                                        item.index === index ? { ...item, label: event.target.value } : item
                                    )))}
                                    maxLength={50}
                                    required
                                    placeholder="項目名（例: 所属）"
                                />
                            )}
                        </li>
                    );
                })}
            </ul>
        </fieldset>
    );
}
