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


/** 表計算ソフトで数式として解釈されうる先頭文字 */
const FORMULA_PREFIXES = ['=', '+', '-', '@', '\t', '\r'];

type CsvCell = string | number | boolean | null | undefined;


/**
 * CSVのセルを文字列化する。
 *
 * ユーザー入力に由来する値が表計算ソフトで数式として実行されないよう（CSVインジェクション対策）、
 * 数式として解釈されうる文字で始まる文字列には先頭に `'` を付与する。
 *
 * @param value - セルの値
 * @returns エスケープ済みのセル
 */
function toCsvCell(value: CsvCell): string {
    if (value === null || value === undefined) return '""';
    let text = String(value);
    if (typeof value === 'string' && FORMULA_PREFIXES.some((prefix) => text.startsWith(prefix))) {
        text = `'${text}`;
    }
    return `"${text.replaceAll('"', '""')}"`;
}


/**
 * 行の配列からCSV（RFC 4180準拠、CRLF改行）を生成する。
 *
 * Excelで文字化けしないよう、先頭にBOMを付与する。
 *
 * @param rows - 行の配列（先頭行をヘッダーとして扱う場合はヘッダーを含める）
 * @returns CSV文字列
 */
export function buildCsv(rows: CsvCell[][]): string {
    return `\uFEFF${rows.map((row) => row.map((cell) => toCsvCell(cell)).join(',')).join('\r\n')}\r\n`;
}


/**
 * `Content-Disposition` ヘッダーの値を生成する。日本語のファイル名にも対応する（RFC 6266 / RFC 5987）。
 *
 * @param filename - ダウンロード時のファイル名
 * @param fallback - `filename*` に対応しないクライアント向けのASCIIのファイル名
 * @returns ヘッダーの値
 */
export function buildContentDisposition(filename: string, fallback: string): string {
    const safeName = filename.replaceAll(/[\\/:*?"<>|\r\n]/g, '_');
    return `attachment; filename="${fallback}"; filename*=UTF-8''${encodeURIComponent(safeName)}`;
}
