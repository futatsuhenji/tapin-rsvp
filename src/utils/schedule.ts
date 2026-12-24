// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import 'server-only';

// 日程調整（種別がSCHEDULEのアンケート）の内容（`surveys.data`）と回答（`survey_responses.data`）の形式。

import cuid from 'cuid';
import { and, desc, eq } from 'drizzle-orm';
import { z } from 'zod';

import { SurveyType } from '@/db/enums';
import { surveys } from '@/db/schema';
import { logger } from '@/lib/logger';
import { failure, success } from '@/utils/action';
import { MAX_CANDIDATES, MAX_SCHEDULE_COMMENT_LENGTH, formatPeriod } from '@/utils/scheduleLabels';
import { getSurveyStatus } from '@/utils/surveyStatus';

import type { DatabaseOrTransaction } from '@/lib/database';
import type { ActionResult } from '@/utils/action';
import type { SurveyRow } from '@/utils/survey';
import type { SurveyStatus } from '@/utils/surveyStatus';


/** 日程調整の種別（`src/utils/survey.ts` の関数に渡す） */
export const SCHEDULE_TYPES = [SurveyType.SCHEDULE] as const;


const idSchema = z.string().regex(/^[a-z0-9]{20,40}$/);

/** 日時（同じ日時が同じ文字列になるよう、表記を揃える） */
const dateTimeSchema = z.iso.datetime().transform((value) => new Date(value).toISOString());

const candidateSchema = z.object({
    /** 候補日のID。日時を変更した候補日には、新しいIDを付ける（以前の回答が、変更後の日時への回答に見えないようにするため） */
    id: idSchema,
    startsAt: dateTimeSchema,
    endsAt: dateTimeSchema.nullable(),
});

/** 確定した日程 */
const decisionSchema = z.object({
    candidateId: idSchema,
    decidedAt: dateTimeSchema,
    /** 確定する前のイベントの日時（確定を取り消したときに戻す） */
    previous: z.object({ startsAt: dateTimeSchema.nullable(), endsAt: dateTimeSchema.nullable() }),
});

/** `surveys.data` の形式 */
const scheduleSchema = z.object({
    description: z.string(),
    /** 開始日時の順に並べた候補日 */
    candidates: z.array(candidateSchema),
    decision: decisionSchema.nullable(),
    /** 編集するたびに増える番号（ほかの管理者の編集を上書きしないために用いる） */
    revision: z.number().int().positive(),
});

const choiceSchema = z.enum(['yes', 'maybe', 'no']);

/** `survey_responses.data` の形式。回答の後に追加された候補日のIDは含まない */
const scheduleResponseSchema = z.object({
    answers: z.record(idSchema, choiceSchema),
    comment: z.string(),
});

export type Schedule = z.infer<typeof scheduleSchema>;
export type ScheduleCandidate = z.infer<typeof candidateSchema>;
export type ScheduleChoice = z.infer<typeof choiceSchema>;
export type ScheduleResponse = z.infer<typeof scheduleResponseSchema>;

/** 日程調整の状態（受付状況に、日程が確定した状態を加えたもの） */
export type ScheduleStatus = SurveyStatus | 'decided';

/** 日程調整の行と、検証済みの内容 */
export type ScheduleSurvey = { survey: SurveyRow; schedule: Schedule };


/**
 * DBから読み出した日程調整の内容を検証する。
 *
 * @param data - `surveys.data` の値
 * @returns 日程調整の内容（形式が正しくない場合は null）
 */
export function parseSchedule(data: unknown): Schedule | null {
    const parsed = scheduleSchema.safeParse(data);
    if (parsed.success) return parsed.data;
    logger.error({ err: parsed.error }, 'Invalid schedule data');
    return null;
}


/**
 * DBから読み出した日程調整への回答を検証する。
 *
 * @param data - `survey_responses.data` の値
 * @returns 回答（形式が正しくない場合は null）
 */
export function parseScheduleResponse(data: unknown): ScheduleResponse | null {
    const parsed = scheduleResponseSchema.safeParse(data);
    if (parsed.success) return parsed.data;
    logger.error({ err: parsed.error }, 'Invalid schedule response data');
    return null;
}


/**
 * イベントの日程調整を取得する。日程調整は、1つのイベントに1つまでとする。
 *
 * @param database - データベースクライアントまたはトランザクション
 * @param eventId - イベントID
 * @returns 日程調整（ない場合は null）
 */
export async function findSchedule(database: DatabaseOrTransaction, eventId: string): Promise<ScheduleSurvey | null> {
    const [survey] = await database
        .select()
        .from(surveys)
        .where(and(eq(surveys.eventId, eventId), eq(surveys.type, SurveyType.SCHEDULE)))
        .orderBy(desc(surveys.createdAt))
        .limit(1);
    const schedule = survey && parseSchedule(survey.data);
    return schedule ? { survey, schedule } : null;
}


/**
 * 日程調整の状態を判定する。
 *
 * @param source - 日程調整
 * @param now - 判定の基準とする日時
 * @returns 下書き・受付中・受付終了・日程確定のいずれか
 */
export function getScheduleStatus({ survey, schedule }: ScheduleSurvey, now: Date = new Date()): ScheduleStatus {
    return schedule.decision ? 'decided' : getSurveyStatus(survey, now);
}


/**
 * すべての候補日に回答しているかを判定する。
 *
 * @param schedule - 日程調整の内容
 * @param response - 回答（未回答の場合は null）
 * @returns 未回答の候補日がなければ true
 */
export function hasAnsweredAll(schedule: Schedule, response: ScheduleResponse | null): boolean {
    return response !== null && schedule.candidates.every(({ id }) => id in response.answers);
}


const scheduleInputSchema = z.object({
    description: z.string().trim().max(2000, '説明は2000文字以内で入力してください'),
    closesAt: dateTimeSchema.nullable(),
    /** 編集を始めたときの `revision`（新しく作成する場合は0） */
    revision: z.number().int(),
    candidates: z
        .array(z.object({
            /** 既存の候補日のID（追加した候補日の場合は null） */
            id: z.string().nullable(),
            startsAt: dateTimeSchema,
            endsAt: dateTimeSchema.nullable(),
        }))
        .min(1, '候補日を1つ以上追加してください')
        .max(MAX_CANDIDATES, `候補日は${MAX_CANDIDATES}件までです`),
    /** 回答が届いていることを確認したうえで削除した候補日のID */
    confirmedRemovals: z.array(z.string()),
});

/** 編集画面で入力する日程調整の内容 */
export type ScheduleInput = z.infer<typeof scheduleInputSchema>;


/**
 * 管理者が入力した内容を検証し、日程調整の新しい内容を作成する。
 *
 * 回答が届いた候補日の日時の変更は、その候補日の削除と新しい候補日の追加として扱う。
 *
 * @param current - 現在の内容（新しく作成する場合は null）
 * @param input - 入力された内容
 * @param answeredIds - 回答が届いている候補日のID
 * @param now - 判定の基準とする日時
 * @returns 新しい内容と締切、または修正が必要な箇所を示すメッセージ
 */
export function reviseSchedule(
    current: Schedule | null,
    input: unknown,
    answeredIds: ReadonlySet<string>,
    now: Date = new Date(),
): ActionResult<{ schedule: Schedule; closesAt: Date | null }> {
    const parsed = scheduleInputSchema.safeParse(input);
    if (!parsed.success) {
        const { path, message } = parsed.error.issues[0];
        return failure(path.length > 1 || path[0] === 'closesAt' ? '日時が正しくありません' : message);
    }
    const { description, closesAt, revision, candidates: inputs, confirmedRemovals } = parsed.data;
    if (revision !== (current?.revision ?? 0)) {
        return failure('ほかの管理者が内容を変更しました。ページを読み込み直してから、もう一度編集してください');
    }

    const candidates: ScheduleCandidate[] = [];
    const periods = new Set<string>();
    for (const { id, startsAt, endsAt } of inputs) {
        const label = formatPeriod({ startsAt, endsAt });
        if (endsAt && endsAt <= startsAt) return failure(`${label}: 終了日時は、開始日時より後にしてください`);
        if (periods.has(`${startsAt}/${endsAt}`)) return failure(`${label}: 同じ候補日があります`);
        periods.add(`${startsAt}/${endsAt}`);

        const existing = current?.candidates.find((candidate) => (
            candidate.id === id && candidate.startsAt === startsAt && candidate.endsAt === endsAt
        ));
        if (!existing && new Date(startsAt) <= now) return failure(`${label}: 過去の日時は候補日にできません`);
        candidates.push(existing ?? { id: cuid(), startsAt, endsAt });
    }

    const keptIds = new Set(candidates.map(({ id }) => id));
    const hasUnconfirmedRemoval = current?.candidates.some(({ id }) => (
        !keptIds.has(id) && answeredIds.has(id) && !confirmedRemovals.includes(id)
    ));
    if (hasUnconfirmedRemoval) {
        return failure('変更または削除した候補日に、新しい回答が届きました。ページを読み込み直してから、もう一度編集してください');
    }

    return success({
        schedule: {
            description,
            candidates: candidates.toSorted((a, b) => (
                a.startsAt.localeCompare(b.startsAt) || (a.endsAt ?? '').localeCompare(b.endsAt ?? '')
            )),
            decision: current?.decision ?? null,
            revision: revision + 1,
        },
        closesAt: closesAt ? new Date(closesAt) : null,
    });
}


const responseInputSchema = z.object({
    answers: z.record(z.string(), choiceSchema),
    comment: z.string().trim().max(
        MAX_SCHEDULE_COMMENT_LENGTH,
        `コメントは${MAX_SCHEDULE_COMMENT_LENGTH}文字以内で入力してください`,
    ),
});

/** 回答画面で入力する回答 */
export type ScheduleResponseInput = z.infer<typeof responseInputSchema>;


/**
 * 参加者が入力した回答を検証し、`survey_responses.data` に保存する値に変換する。すべての候補日への回答を必須とする。
 *
 * @param schedule - 現在の日程調整の内容
 * @param input - 入力された回答
 * @returns 保存する値、または修正が必要な内容を示すメッセージ
 */
export function buildScheduleResponse(schedule: Schedule, input: unknown): ActionResult<ScheduleResponse> {
    const parsed = responseInputSchema.safeParse(input);
    if (!parsed.success) {
        const { path, message } = parsed.error.issues[0];
        return failure(path[0] === 'comment' ? message : '回答の形式が正しくありません');
    }
    const { answers, comment } = parsed.data;
    const candidateIds = new Set(schedule.candidates.map(({ id }) => id));
    if (Object.keys(answers).some((id) => !candidateIds.has(id))) {
        return failure('候補日が変更されました。内容を確認して、もう一度送信してください');
    }
    if (Object.keys(answers).length < candidateIds.size) {
        return failure('回答していない候補日があります。すべての候補日に回答してください');
    }
    return success({ answers, comment });
}


/** 日程を確定する前に確認が必要な事項 */
export type DecisionWarning = 'overwrite' | 'invited' | 'deadline' | 'past';

/** 日程の確定に関わるイベントの状態 */
export type DecisionTarget = {
    startsAt: string | null;
    endsAt: string | null;
    registrationEndsAt: string | null;
    /** 招待メールを1人以上に送信したか */
    invited: boolean;
};


/**
 * 候補日の日時が、イベントの日時と同じかを判定する。
 *
 * @param candidate - 候補日
 * @param event - イベントの日時
 * @returns 開始日時と終了日時がどちらも同じであれば true
 */
export function isSamePeriod(
    candidate: Pick<ScheduleCandidate, 'startsAt' | 'endsAt'>,
    event: Pick<DecisionTarget, 'startsAt' | 'endsAt'>,
): boolean {
    return candidate.startsAt === event.startsAt && candidate.endsAt === event.endsAt;
}


/**
 * 候補日に日程を確定する前に、管理者の確認が必要な事項を調べる。
 *
 * @param candidate - 確定する候補日
 * @param event - 現在のイベントの状態
 * @param now - 判定の基準とする日時
 * @returns 確認が必要な事項
 */
export function getDecisionWarnings(
    candidate: ScheduleCandidate,
    event: DecisionTarget,
    now: Date = new Date(),
): DecisionWarning[] {
    const isChanged = !isSamePeriod(candidate, event);
    const warnings: Array<DecisionWarning | false> = [
        isChanged && (event.startsAt !== null || event.endsAt !== null) && 'overwrite',
        isChanged && event.invited && 'invited',
        event.registrationEndsAt !== null && event.registrationEndsAt > candidate.startsAt && 'deadline',
        new Date(candidate.startsAt) <= now && 'past',
    ];
    return warnings.filter((warning) => warning !== false);
}
