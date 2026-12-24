// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import { Select } from '@/components/ui/form';
import {
    ADMINISTRATOR_ROLES,
    ADMINISTRATOR_ROLE_DESCRIPTIONS,
    ADMINISTRATOR_ROLE_LABELS,
} from '@/utils/administratorRole';

import type { AdministratorRole } from '@/db/enums';

/** 管理者の役割の選択欄 */
export function AdministratorRoleSelect({ value, onChange, ...properties }: Omit<
    React.ComponentProps<'select'>,
    'value' | 'onChange' | 'children'
> & {
    value: AdministratorRole;
    onChange: (role: AdministratorRole) => void;
}) {
    return (
        <Select value={value} onChange={(event) => onChange(event.target.value as AdministratorRole)} {...properties}>
            {ADMINISTRATOR_ROLES.map((role) => (
                <option key={role} value={role}>{ADMINISTRATOR_ROLE_LABELS[role]}</option>
            ))}
        </Select>
    );
}

/** 役割ごとにできることの説明 */
export function AdministratorRoleGuide({ className }: { className?: string }) {
    return (
        <dl className={className}>
            {ADMINISTRATOR_ROLES.map((role) => (
                <div key={role} className="flex gap-3 py-0.5 text-sm">
                    <dt className="w-20 shrink-0 font-bold">{ADMINISTRATOR_ROLE_LABELS[role]}</dt>
                    <dd className="text-muted-foreground">{ADMINISTRATOR_ROLE_DESCRIPTIONS[role]}</dd>
                </div>
            ))}
        </dl>
    );
}
