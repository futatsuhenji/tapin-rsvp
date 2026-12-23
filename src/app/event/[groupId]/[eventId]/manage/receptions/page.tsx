// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import ReceptionManager from './_components/receptionManager';
import { getReceptionData } from './actions';
import { Page, PageHeader } from '@/components/page';
import RefreshButton from '@/components/refreshButton';
import { ButtonLink } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { requireEventRole } from '@/utils/action';
import { RECEPTION_EDIT_ROLES, RECEPTION_VIEW_ROLES } from '@/utils/administratorRole';

import type { ReceptionData } from './actions';

export default async function ReceptionManagePage({ params }: { params: Promise<{ groupId: string; eventId: string }> }) {
    const { groupId, eventId } = await params;
    const { role } = await requireEventRole(groupId, eventId, RECEPTION_VIEW_ROLES);
    const canEdit = RECEPTION_EDIT_ROLES.includes(role);
    const { attendees, reception, fee } = await getReceptionData(groupId, eventId);

    return (
        <Page width="6xl" className="space-y-6">
            <PageHeader
                title="当日受付"
                description={canEdit && (
                    <p>参加者がイベントページに表示するQRコードを読み取るか、一覧から受付してください。</p>
                )}
                actions={(
                    <>
                        <RefreshButton size="sm">最新の状態に更新</RefreshButton>
                        {canEdit && (
                            <ButtonLink href={`/event/${groupId}/${eventId}/register`} size="sm">
                                当日参加の登録ページ
                            </ButtonLink>
                        )}
                    </>
                )}
            />
            <ReceptionProgress reception={reception} fee={fee} />
            <ReceptionManager groupId={groupId} eventId={eventId} attendees={attendees} canEdit={canEdit} />
        </Page>
    );
}

/** 受付した人数と、会費の徴収状況 */
function ReceptionProgress({ reception, fee }: Pick<ReceptionData, 'reception' | 'fee'>) {
    const items = [
        {
            label: '受付済み',
            value: `${reception.checkedIn}`,
            total: ` / ${reception.total} 名`,
            rest: `未受付 ${reception.pending} 名`,
            ratio: reception.total > 0 ? reception.checkedIn / reception.total : 0,
        },
        {
            label: '会費の徴収',
            value: fee.totalPaid.toLocaleString(),
            total: ` / ${fee.totalDue.toLocaleString()} 円`,
            rest: `未収 ${fee.remaining.toLocaleString()} 円`,
            ratio: fee.totalDue > 0 ? fee.totalPaid / fee.totalDue : 0,
        },
    ];
    return (
        <Card as="section" aria-label="受付の進み具合" className="grid gap-6 sm:grid-cols-2 sm:gap-10">
            {items.map(({ label, value, total, rest, ratio }) => (
                <div key={label}>
                    <h2 className="text-sm">{label}</h2>
                    <p className="mt-1 text-muted-foreground">
                        <span className="text-4xl font-bold text-foreground tabular-nums">{value}</span>
                        {total}
                    </p>
                    <div aria-hidden="true" className="mt-3 h-3 forced-color-adjust-none overflow-hidden rounded-sm bg-secondary">
                        <div className="h-full bg-present" style={{ width: `${Math.min(ratio, 1) * 100}%` }} />
                    </div>
                    <p className="mt-2 text-sm">{rest}</p>
                </div>
            ))}
        </Card>
    );
}
