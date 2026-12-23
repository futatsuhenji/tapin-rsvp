// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import { Badge } from '@/components/ui/badge';
import { SURVEY_STATUS_LABELS } from '@/utils/questionnaireLabels';

import type { SurveyStatus } from '@/utils/surveyStatus';

const STATUS_TONES = { draft: 'amber', open: 'green', closed: 'gray' } as const;

/** アンケートの受付状況を示すバッジ */
export default function SurveyStatusBadge({ status }: { status: SurveyStatus }) {
    return <Badge tone={STATUS_TONES[status]}>{SURVEY_STATUS_LABELS[status]}</Badge>;
}
