// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import 'server-only';

// 参加者の追加情報（`attendances.details`）の検証と集計。

import { z } from 'zod';

import { failure, success } from '@/utils/action';

import type { ParticipantDetail } from '@/db/schema';
import type { ActionResult } from '@/utils/action';


/** 1人の参加者に登録できる項目の数 */
const MAX_DETAILS = 30;
/** 内容の最大文字数 */
const MAX_VALUE_LENGTH = 500;

const labelSchema = z.string().trim().min(1, '項目名を入力してください').max(50, '項目名は50文字以内で入力してください');

function hasNoDuplicateLabels(items: ReadonlyArray<{ label: string }>): boolean {
    return new Set(items.map(({ label }) => label)).size === items.length;
}

const detailsSchema = z
    .array(z.object({
        label: labelSchema,
        value: z.string().trim().min(1).max(MAX_VALUE_LENGTH, `内容は${MAX_VALUE_LENGTH}文字以内で入力してください`),
    }))
    .max(MAX_DETAILS, `項目は${MAX_DETAILS}個までです`)
    .refine(hasNoDuplicateLabels, '同じ項目名があります');

/** CSVの列（0始まりの列番号）と、取り込み先の項目名の対応 */
const detailColumnsSchema = z
    .array(z.object({ index: z.number().int().nonnegative(), label: labelSchema }))
    .max(MAX_DETAILS, `項目は${MAX_DETAILS}個までです`)
    .refine(hasNoDuplicateLabels, '同じ項目名があります');

export type DetailColumn = z.infer<typeof detailColumnsSchema>[number];


/**
 * 入力された追加情報を検証する。内容が空の項目は除く。
 *
 * @param input - 入力された追加情報
 * @returns 検証済みの追加情報、または修正が必要な内容を示すメッセージ
 */
export function validateDetails(input: ReadonlyArray<ParticipantDetail>): ActionResult<ParticipantDetail[]> {
    const shape = z.array(z.object({ label: z.string(), value: z.string() })).safeParse(input);
    if (!shape.success) return failure('追加情報の形式が正しくありません');
    const parsed = detailsSchema.safeParse(shape.data.filter(({ value }) => value.trim() !== ''));
    return parsed.success ? success(parsed.data) : failure(parsed.error.issues[0].message);
}


/**
 * CSVから追加情報として取り込む列の指定を検証する。
 *
 * @param input - 列の指定（JSON文字列。指定がない場合は null）
 * @returns 検証済みの列の指定、または修正が必要な内容を示すメッセージ
 */
export function parseDetailColumns(input: FormDataEntryValue | null): ActionResult<DetailColumn[]> {
    if (input === null) return success([]);
    let data: unknown;
    try {
        data = JSON.parse(String(input));
    } catch {
        return failure('取り込む列の指定が正しくありません');
    }
    const parsed = detailColumnsSchema.safeParse(data);
    return parsed.success ? success(parsed.data) : failure(parsed.error.issues[0].message);
}


/**
 * 登録済みの追加情報に、新しい追加情報を加える。同じ項目は新しい内容で置き換える。
 *
 * @param current - 登録済みの追加情報
 * @param added - 加える追加情報
 * @returns 加えた後の追加情報、または項目が多すぎることを示すメッセージ
 */
export function mergeDetails(
    current: readonly ParticipantDetail[],
    added: readonly ParticipantDetail[],
): ActionResult<ParticipantDetail[]> {
    const merged = new Map([...current, ...added].map(({ label, value }) => [label, value]));
    if (merged.size > MAX_DETAILS) return failure(`項目は1人につき${MAX_DETAILS}個までです`);
    return success(Array.from(merged, ([label, value]) => ({ label, value })));
}


/**
 * 参加者に登録されている項目名を、重複を除いて登場順に集める。
 *
 * @param participants - 参加者
 * @returns 項目名の一覧
 */
export function collectDetailLabels(
    participants: ReadonlyArray<{ details: readonly ParticipantDetail[] }>,
): string[] {
    return [...new Set(participants.flatMap(({ details }) => details.map(({ label }) => label)))];
}
