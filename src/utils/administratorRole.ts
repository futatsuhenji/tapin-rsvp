// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import { AdministratorRole } from '@/db/enums';


/** 役割の一覧（強い順） */
export const ADMINISTRATOR_ROLES: readonly AdministratorRole[] = [
    AdministratorRole.ADMINISTRATOR,
    AdministratorRole.RECEPTIONIST,
    AdministratorRole.VIEWER,
];

/** 役割の表記 */
export const ADMINISTRATOR_ROLE_LABELS: Record<AdministratorRole, string> = {
    ADMINISTRATOR: '管理者',
    RECEPTIONIST: '受付担当',
    VIEWER: '閲覧者',
};

/** 役割ごとにできること */
export const ADMINISTRATOR_ROLE_DESCRIPTIONS: Record<AdministratorRole, string> = {
    ADMINISTRATOR: 'すべての操作ができます。',
    RECEPTIONIST: '当日受付と会費の徴収だけ可能です。',
    VIEWER: '出欠と受付状況の閲覧だけ可能です。メールアドレスと追加情報は表示されません。',
};

/** 出欠状況を閲覧できる役割 */
export const ATTENDANCE_VIEW_ROLES: readonly AdministratorRole[] = [
    AdministratorRole.ADMINISTRATOR,
    AdministratorRole.VIEWER,
];

/** 当日受付の状況を閲覧できる役割 */
export const RECEPTION_VIEW_ROLES: readonly AdministratorRole[] = ADMINISTRATOR_ROLES;

/** 当日受付と会費の徴収ができる役割 */
export const RECEPTION_EDIT_ROLES: readonly AdministratorRole[] = [
    AdministratorRole.ADMINISTRATOR,
    AdministratorRole.RECEPTIONIST,
];


/**
 * 最も強い役割を選ぶ（強い順に、管理者・受付担当・閲覧者）。
 *
 * @param roles - 比較する役割（役割がない場合は null または undefined）
 * @returns 最も強い役割（いずれもない場合は null）
 */
export function getStrongestRole(roles: ReadonlyArray<AdministratorRole | null | undefined>): AdministratorRole | null {
    return ADMINISTRATOR_ROLES.find((role) => roles.includes(role)) ?? null;
}


/**
 * 参加者の情報から、役割に応じて見せないものを除く。
 *
 * 閲覧者にはメールアドレスを見せない。名前を指定せずに追加した参加者は名前がメールアドレスになるため、名前も置き換える。
 *
 * @param participant - 参加者
 * @param role - 閲覧する人の役割
 * @returns 参加者（閲覧者の場合はメールアドレスを除いたもの）
 */
export function limitParticipantByRole<T extends { name: string; email: string }>(
    participant: T,
    role: AdministratorRole,
): Omit<T, 'email'> & { email: string | null } {
    if (role !== AdministratorRole.VIEWER) return participant;
    const isNameEmail = participant.name.trim().toLowerCase() === participant.email.toLowerCase();
    return { ...participant, name: isNameEmail ? '（名前未登録）' : participant.name, email: null };
}
