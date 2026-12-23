// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import { ButtonLink } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { buildSchedulePath } from '@/utils/attendance';
import { formatDateTime } from '@/utils/dateTime';
import { getScheduleStatus, hasAnsweredAll, parseScheduleResponse } from '@/utils/schedule';
import { findSurveyResponse } from '@/utils/survey';

import type { ScheduleSurvey } from '@/utils/schedule';

/** 日程調整への回答の案内（日程が確定するまでの間に表示する） */
export default async function ScheduleSection({ groupId, eventId, userId, scheduleSurvey, beforeAttendance }: {
    groupId: string;
    eventId: string;
    userId: string;
    /** 公開済みで、日程が確定していない日程調整 */
    scheduleSurvey: ScheduleSurvey;
    /** 出欠の回答欄の代わりに表示しているか */
    beforeAttendance: boolean;
}) {
    const { survey, schedule } = scheduleSurvey;
    const isOpen = getScheduleStatus(scheduleSurvey) === 'open';
    if (!isOpen && !beforeAttendance) return null;

    const row = await findSurveyResponse(survey.id, userId);
    const response = row && parseScheduleResponse(row.data);
    const isComplete = hasAnsweredAll(schedule, response);
    const pendingLabel = response ? '追加された候補日が未回答' : '未回答';
    const answerLabel = response ? '回答を修正' : '候補日に回答する';

    return (
        <Card as="section">
            <h2 className="text-lg font-bold">日程調整</h2>
            {beforeAttendance && (
                <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                    イベントの日程を決めています。日程が決まった後に、出欠の回答を受け付けます。
                </p>
            )}
            <div className="mt-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
                <p className="flex flex-wrap gap-x-4 text-sm text-muted-foreground">
                    <span>{isComplete ? '回答済み' : pendingLabel}</span>
                    {isOpen && survey.closesAt && <span>締切 {formatDateTime(survey.closesAt.toISOString())}</span>}
                    {!isOpen && <span>受付終了</span>}
                </p>
                {(isOpen || response) && (
                    <ButtonLink
                        href={buildSchedulePath({ groupId, eventId })}
                        variant={isOpen && !isComplete ? 'primary' : 'secondary'}
                        size="sm"
                        className="shrink-0"
                    >
                        {isOpen ? answerLabel : '回答を確認'}
                    </ButtonLink>
                )}
            </div>
        </Card>
    );
}
