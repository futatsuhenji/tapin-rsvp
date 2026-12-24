// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import 'server-only';

// アンケートの種別（事前・事後アンケート、日程調整など）によらない処理。
// 種別ごとの内容（`data` の形式）は、呼び出し側で検証する。

import { and, asc, eq, inArray, isNotNull } from 'drizzle-orm';

import { AttendanceType } from '@/db/enums';
import { attendances, events, surveyResponses, surveys, users } from '@/db/schema';
import { failure, success } from '@/utils/action';
import { getAttendanceTokenFromCookieStore, getJwtFromCookieStore } from '@/utils/auth';
import { getDatabase } from '@/lib/database';
import { getEventMailSender } from '@/utils/eventMail';
import { recordDeliveryResults, sendMails } from '@/utils/mailSender';
import { getSurveyStatus } from '@/utils/surveyStatus';

import type { SurveyType } from '@/db/enums';
import type { DatabaseOrTransaction } from '@/lib/database';
import type { ActionResult } from '@/utils/action';
import type { MailMessage } from '@/utils/mailSender';


/** アンケートの行（`data` は検証前の値） */
export type SurveyRow = typeof surveys.$inferSelect;

/** アンケートの所在。`types` に含まれない種別のアンケートは、存在しないものとして扱う */
export type SurveyLocator = {
    eventId: string;
    surveyId: string;
    types: readonly SurveyType[];
};

/** アンケートの回答者（イベントに登録済みの参加者） */
export type SurveyRespondent = {
    userId: string;
    name: string;
    email: string;
};


function whereSurvey({ eventId, surveyId, types }: SurveyLocator) {
    return and(eq(surveys.id, surveyId), eq(surveys.eventId, eventId), inArray(surveys.type, [...types]));
}


/**
 * イベントのアンケートを取得する。他のイベントのアンケートは取得できない。
 *
 * @param database - データベースクライアントまたはトランザクション
 * @param locator - アンケートの所在
 * @returns アンケート（存在しない場合は null）
 */
export async function findSurvey(database: DatabaseOrTransaction, locator: SurveyLocator): Promise<SurveyRow | null> {
    const [survey] = await database.select().from(surveys).where(whereSurvey(locator));
    return survey ?? null;
}


/**
 * アンケートを取得し、トランザクションの終了まで、他の処理による変更と回答の受付を待たせる。
 *
 * 回答の有無を確認してから内容の変更や削除を行う場合に使用する。
 *
 * @param tx - トランザクション
 * @param locator - アンケートの所在
 * @returns アンケート（存在しない場合は null）
 */
export async function lockSurvey(tx: DatabaseOrTransaction, locator: SurveyLocator): Promise<SurveyRow | null> {
    const [survey] = await tx.select().from(surveys).where(whereSurvey(locator)).for('update');
    return survey ?? null;
}


/**
 * リクエストを行ったユーザーを、イベントに登録済みの参加者として特定する。
 *
 * ログイン中のユーザーが参加者であればそのユーザー、そうでなければメールのリンクで指定された参加者とする。
 * （別のアカウントでログインしていても、メールのリンクから回答できるようにするため）
 *
 * @param groupId - グループID
 * @param eventId - イベントID
 * @returns 回答者（参加者でない場合は null）と、ログインまたはメールのリンクにより認証済みかどうか
 */
export async function getSurveyRespondent(
    groupId: string,
    eventId: string,
): Promise<{ respondent: SurveyRespondent | null; authenticated: boolean }> {
    const session = await getJwtFromCookieStore();
    const attendanceToken = await getAttendanceTokenFromCookieStore(eventId);
    const userIds = [session?.user.id, attendanceToken?.user.id].filter((id) => id !== undefined);

    const database = await getDatabase();
    for (const userId of userIds) {
        const [respondent] = await database
            .select({ userId: users.id, name: users.name, email: users.email })
            .from(attendances)
            .innerJoin(events, eq(events.id, attendances.eventId))
            .innerJoin(users, eq(users.id, attendances.userId))
            .where(and(
                eq(attendances.eventId, eventId),
                eq(events.groupId, groupId),
                eq(attendances.userId, userId),
            ));
        if (respondent) return { respondent, authenticated: true };
    }
    return { respondent: null, authenticated: userIds.length > 0 };
}


/**
 * 参加者が現在回答できるアンケートを取得する。
 *
 * @param eventId - イベントID
 * @param userId - 参加者のユーザーID
 * @param types - 対象とする種別
 * @returns アンケートと、回答済みかどうか
 */
export async function findOpenSurveys(
    eventId: string,
    userId: string,
    types: readonly SurveyType[],
): Promise<Array<{ survey: SurveyRow; hasResponded: boolean }>> {
    const database = await getDatabase();
    const rows = await database
        .select({ survey: surveys, respondedUserId: surveyResponses.userId })
        .from(surveys)
        .leftJoin(surveyResponses, and(eq(surveyResponses.surveyId, surveys.id), eq(surveyResponses.userId, userId)))
        .where(and(eq(surveys.eventId, eventId), inArray(surveys.type, [...types]), isNotNull(surveys.publishedAt)))
        .orderBy(asc(surveys.publishedAt));
    return rows
        .filter(({ survey }) => getSurveyStatus(survey) === 'open')
        .map(({ survey, respondedUserId }) => ({ survey, hasResponded: respondedUserId !== null }));
}


/**
 * 参加者自身の回答を取得する。
 *
 * @param surveyId - アンケートID
 * @param userId - 参加者のユーザーID
 * @returns 回答（未回答の場合は null。`data` は検証前の値）
 */
export async function findSurveyResponse(
    surveyId: string,
    userId: string,
): Promise<{ data: unknown; updatedAt: Date } | null> {
    const database = await getDatabase();
    const [response] = await database
        .select({ data: surveyResponses.data, updatedAt: surveyResponses.updatedAt })
        .from(surveyResponses)
        .where(and(eq(surveyResponses.surveyId, surveyId), eq(surveyResponses.userId, userId)));
    return response ?? null;
}


/**
 * リクエストを行った参加者の回答を保存する。回答済みの場合は上書きする。
 *
 * 参加者でない場合、および受付中でない場合は保存しない。
 *
 * @param locator - グループIDとアンケートの所在
 * @param buildData - 保存中に変更されないことが保証されたアンケートの内容をもとに、回答を検証して保存する値を返す関数
 * @returns 回答を保存した日時
 */
export async function saveSurveyResponse(
    { groupId, ...locator }: SurveyLocator & { groupId: string },
    buildData: (survey: SurveyRow) => ActionResult<unknown>,
): Promise<ActionResult<{ updatedAt: string }>> {
    const { respondent, authenticated } = await getSurveyRespondent(groupId, locator.eventId);
    if (!respondent) {
        return failure(authenticated
            ? 'このイベントの参加者として登録されていないため、回答できません'
            : 'もう一度メールのリンクから開くか、ログインしてください');
    }

    const database = await getDatabase();
    return database.transaction(async (tx) => {
        // 検証してから保存するまでの間に、設問の変更・受付の終了・削除が行われないようにする
        const [survey] = await tx.select().from(surveys).where(whereSurvey(locator)).for('share');
        const status = survey ? getSurveyStatus(survey) : 'draft';
        if (status === 'draft') return failure('回答先が見つかりません。ページを読み込み直してください');
        if (status === 'closed') return failure('受付を終了したため、回答を保存できませんでした');

        const data = buildData(survey);
        if (!data.ok) return data;

        const updatedAt = new Date();
        await tx.insert(surveyResponses)
            .values({ surveyId: survey.id, userId: respondent.userId, data: data.data, updatedAt })
            .onConflictDoUpdate({
                target: [surveyResponses.surveyId, surveyResponses.userId],
                set: { data: data.data, updatedAt },
            });
        return success({ updatedAt: updatedAt.toISOString() });
    });
}


/** 案内メールの送信対象の範囲（all: 参加者全員、attending: 出席・遅刻早退と回答した参加者） */
export type SurveyAudience = 'all' | 'attending';

/** 案内メールの送信対象となりうる参加者 */
export type SurveyRecipient = SurveyRespondent & {
    /** 参加者ごとの秘密値（回答用リンクの生成に用いる。画面には渡さないこと） */
    secret: string;
    attendance: AttendanceType | null;
    hasResponded: boolean;
};


/**
 * イベントの参加者と、アンケートに回答済みかどうかを取得する。
 *
 * @param eventId - イベントID
 * @param surveyId - アンケートID
 * @returns 参加者
 */
export async function findSurveyRecipients(eventId: string, surveyId: string): Promise<SurveyRecipient[]> {
    const database = await getDatabase();
    const rows = await database
        .select({
            userId: users.id,
            name: users.name,
            email: users.email,
            secret: attendances.secret,
            attendance: attendances.attendance,
            respondedUserId: surveyResponses.userId,
        })
        .from(attendances)
        .innerJoin(users, eq(users.id, attendances.userId))
        .leftJoin(surveyResponses, and(
            eq(surveyResponses.surveyId, surveyId),
            eq(surveyResponses.userId, attendances.userId),
        ))
        .where(eq(attendances.eventId, eventId))
        .orderBy(asc(attendances.createdAt));
    return rows.map(({ respondedUserId, ...recipient }) => ({ ...recipient, hasResponded: respondedUserId !== null }));
}


/**
 * 参加者から、案内メールの送信対象を選ぶ。
 *
 * @param recipients - 参加者
 * @param audience - 対象の範囲
 * @param unansweredOnly - アンケートに未回答の参加者に限るか
 * @returns 送信対象
 */
export function selectSurveyRecipients(
    recipients: readonly SurveyRecipient[],
    audience: SurveyAudience,
    unansweredOnly: boolean,
): SurveyRecipient[] {
    return recipients.filter(({ attendance, hasResponded }) => (
        (audience === 'all'
            || attendance === AttendanceType.PRESENCE
            || attendance === AttendanceType.PRESENCE_PARTIALLY)
        && !(unansweredOnly && hasResponded)
    ));
}


/**
 * 参加者ごとの案内メールを送信し、不達を記録する。
 *
 * @param eventId - イベントID
 * @param recipients - 送信対象
 * @param buildMail - 参加者ごとの件名と本文を生成する関数
 * @returns 送信件数・失敗した件数・失敗のうち不達の件数
 */
export async function sendSurveyMails(
    eventId: string,
    recipients: readonly SurveyRecipient[],
    buildMail: (recipient: SurveyRecipient) => Omit<MailMessage, 'to'>,
): Promise<ActionResult<{ sent: number; failed: number; undeliverable: number }>> {
    if (recipients.length === 0) return failure('送信対象の参加者がいません');
    const sender = await getEventMailSender(await getDatabase(), eventId);
    const result = await sendMails(
        sender,
        recipients.map((recipient) => ({
            key: recipient.userId,
            message: { to: recipient.email, ...buildMail(recipient) },
        })),
    ).finally(() => sender.close());
    const undeliverable = await recordDeliveryResults(eventId, result);
    if (result.sent.length === 0) return failure('メールの送信に失敗しました');
    return success({ sent: result.sent.length, failed: result.failed.length, undeliverable });
}
