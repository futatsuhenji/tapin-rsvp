// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import CheckinResultCard from '../_components/checkinResultCard';
import { checkinByCode } from '../actions';
import { Page, PageHeader } from '@/components/page';
import { ButtonLink } from '@/components/ui/button';
import { Alert } from '@/components/ui/message';
import { failure, requireEventRole } from '@/utils/action';
import { RECEPTION_EDIT_ROLES } from '@/utils/administratorRole';

/** 受付用QRコードのURLを開いたときのページ（開いた時点で受付する。受付済みの場合は何も変更しない） */
export default async function ReceptionCheckinPage({ params, searchParams }: {
    params: Promise<{ groupId: string; eventId: string }>;
    searchParams: Promise<{ code?: string | string[] }>;
}) {
    const { groupId, eventId } = await params;
    const { code } = await searchParams;
    await requireEventRole(groupId, eventId, RECEPTION_EDIT_ROLES);
    const result = typeof code === 'string'
        ? await checkinByCode(groupId, eventId, code)
        : failure('受付用QRコードの情報がありません');

    return (
        <Page width="xl" className="space-y-6">
            <PageHeader title="QRコードで受付" />

            {result.ok ? (
                <CheckinResultCard groupId={groupId} eventId={eventId} result={result.data} />
            ) : (
                <Alert tone="error" className="p-6 text-base">
                    <p className="font-bold">受付できませんでした</p>
                    <p>{result.message}</p>
                </Alert>
            )}

            <div>
                <p className="text-sm text-muted-foreground">
                    続けて受付する場合は、次の参加者のQRコードを読み取ってください。
                </p>
                <ButtonLink href={`/event/${groupId}/${eventId}/manage/receptions`} size="sm" className="mt-3">
                    受付の一覧へ
                </ButtonLink>
            </div>
        </Page>
    );
}
