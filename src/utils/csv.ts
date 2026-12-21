// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only


const normalizeHeader = (value: string): string => value.trim().toLowerCase();


/**
 * CSV文字列を行・列の配列に変換する。空行は除外する。
 *
 * @param text - CSV文字列
 * @returns 行・列の配列
 */
// eslint-disable-next-line sonarjs/cognitive-complexity
export function parseCsv(text: string): string[][] {
    const rows: string[][] = [];
    let row: string[] = [];
    let current = '';
    let inQuotes = false;

    const pushCell = () => {
        row.push(current);
        current = '';
    };

    const pushRow = () => {
        pushCell();
        rows.push(row);
        row = [];
    };

    for (let index = 0; index < text.length; index += 1) {
        const char = text[index];

        if (char === '"') {
            if (inQuotes && text[index + 1] === '"') {
                current += '"';
                index += 1;
            } else {
                inQuotes = !inQuotes;
            }
        } else if (char === ',' && !inQuotes) {
            pushCell();
        } else if ((char === '\n' || char === '\r') && !inQuotes) {
            if (char === '\r' && text[index + 1] === '\n') index += 1;
            pushRow();
        } else {
            current += char;
        }
    }

    if (inQuotes) throw new Error('Unterminated quote in CSV');

    if (current.length > 0 || row.length > 0) pushRow();

    return rows.filter((columns) => columns.some((column) => column.trim() !== ''));
}


/**
 * 列指定（1始まりの列番号またはヘッダー名）を0始まりの列番号に変換する。
 *
 * @param value - 列指定
 * @param header - ヘッダー行
 * @returns 0始まりの列番号、またはnull（特定できない場合）
 */
export function resolveColumnIndex(value: string, header?: string[]): number | null {
    const trimmed = value.trim();
    if (!trimmed) return null;

    const numeric = Number.parseInt(trimmed, 10);
    if (!Number.isNaN(numeric)) {
        const index = numeric - 1;
        return index >= 0 ? index : null;
    }

    if (header) {
        const target = normalizeHeader(trimmed);
        const foundIndex = header.findIndex((cell) => normalizeHeader(cell) === target);
        return foundIndex !== -1 ? foundIndex : null;
    }

    return null;
}
