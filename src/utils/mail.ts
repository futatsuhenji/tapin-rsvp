// SPDX-FileCopyrightText: 2026 Yu Yokoyama <25w6105e@shinshu-u.ac.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import { getMailTransporter } from '@/lib/nodemailer';
import { getEnvironmentValueOrThrow } from '@/utils/environ';
import { buildAttendanceConfirmationMail } from '@/utils/mailTemplates';

import type { AttendanceType } from '@/db/enums';

export const sendAttendanceConfirmationMail = async ({
    to,
    userName,
    eventName,
    attendance,
    groupId,
    eventId,
    token,
}: {
    to: string;
    userName: string;
    eventName: string;
    attendance: AttendanceType;
    groupId: string;
    eventId: string;
    token: string;
}) => {
    const transporter = await getMailTransporter();
    await transporter.sendMail({
        from: `"Tap'n出欠" <${await getEnvironmentValueOrThrow('SMTP_USER')}>`,
        to,
        subject: `【Tap'n出欠】「${eventName}」回答控え`,
        ...buildAttendanceConfirmationMail({
            origin: process.env.NEXT_PUBLIC_APP_URL!,
            groupId,
            eventId,
            token,
            userName,
            eventName,
            attendance,
        }),
    });
};
