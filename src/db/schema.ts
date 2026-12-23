// SPDX-FileCopyrightText: 2026 KATO Hayate <dev@hayatek.jp>
// SPDX-License-Identifier: AGPL-3.0-only

import cuid from 'cuid';
import { relations, sql } from 'drizzle-orm';
import {
    bigint,
    boolean,
    customType,
    foreignKey,
    index,
    integer,
    jsonb,
    pgEnum,
    pgTable,
    primaryKey,
    text,
    timestamp,
    uniqueIndex,
} from 'drizzle-orm/pg-core';

import { AttendanceType, DirectMailForwarding, SurveyType } from './enums';


// 制約・インデックス名は、Prismaで作成した既存のデータベースと一致させている。


/** 大文字・小文字を区別しない文字列（citext拡張） */
const citext = customType<{ data: string }>({
    dataType: () => 'citext',
});

/** バイナリ */
const bytea = customType<{ data: Uint8Array<ArrayBuffer>; driverData: Buffer }>({
    dataType: () => 'bytea',
    toDriver: (value) => Buffer.from(value),
    fromDriver: (value) => new Uint8Array(value),
});

/** タイムゾーン付きの日時 */
const timestamptz = (name: string) => timestamp(name, { withTimezone: true });

/** 作成日時 */
const createdAt = () => timestamptz('created_at').notNull().default(sql`CURRENT_TIMESTAMP`);

/** 作成日時・更新日時 */
const timestamps = () => ({
    createdAt: createdAt(),
    updatedAt: timestamptz('updated_at').notNull().default(sql`CURRENT_TIMESTAMP`).$onUpdate(() => new Date()),
});

/** CUIDによる主キー */
const cuidId = () => text('id').primaryKey().$defaultFn(() => cuid());

/** Prismaの既定と同じ参照動作の外部キー */
const fk = (config: Parameters<typeof foreignKey>[0]) => foreignKey(config).onDelete('restrict').onUpdate('cascade');


/** アンケート種別 */
export const surveyType = pgEnum('SURVEY_TYPE', Object.values(SurveyType) as [SurveyType, ...SurveyType[]]);

/** 出欠種別（未回答を含む） */
export const attendanceType = pgEnum(
    'ATTENDANCE_TYPE',
    Object.values(AttendanceType) as [AttendanceType, ...AttendanceType[]],
);

/** 参加者から受信したメールの、管理者への転送 */
export const directMailForwarding = pgEnum(
    'DIRECT_MAIL_FORWARDING',
    Object.values(DirectMailForwarding) as [DirectMailForwarding, ...DirectMailForwarding[]],
);


/** ユーザー */
export const users = pgTable('users', {
    id: cuidId(),
    email: citext('email').notNull(),
    name: text('name').notNull(),
    ...timestamps(),
}, (t) => [
    uniqueIndex('users_email_key').on(t.email),
]);


/** パスキー（WebAuthnの認証情報） */
export const passkeys = pgTable('passkeys', {
    /** 認証情報ID（Base64URL） */
    id: text('id').primaryKey(),
    userId: text('user_id').notNull(),
    publicKey: bytea('public_key').notNull(),
    /** 署名カウンター（32ビット符号なし整数） */
    counter: bigint('counter', { mode: 'number' }).notNull().default(0),
    transports: text('transports').array().default(sql`ARRAY[]::TEXT[]`),
    /** singleDevice または multiDevice */
    deviceType: text('device_type').notNull(),
    backedUp: boolean('backed_up').notNull(),
    lastUsedAt: timestamptz('last_used_at'),
    ...timestamps(),
}, (t) => [
    index('passkeys_user_id_idx').on(t.userId),
    foreignKey({ name: 'passkeys_user_id_fkey', columns: [t.userId], foreignColumns: [users.id] })
        .onDelete('cascade').onUpdate('cascade'),
]);


/** イベントグループ */
export const eventGroups = pgTable('event_groups', {
    id: cuidId(),
    name: text('name').notNull(),
    description: text('description'),
    ownerId: text('owner_id').notNull(),
    ...timestamps(),
}, (t) => [
    fk({ name: 'event_groups_owner_id_fkey', columns: [t.ownerId], foreignColumns: [users.id] }),
]);


/** イベントグループ管理者 */
export const eventGroupAdministrators = pgTable('event_group_administrators', {
    groupId: text('group_id').notNull(),
    userId: text('user_id').notNull(),
    ...timestamps(),
}, (t) => [
    primaryKey({ name: 'event_group_administrators_pkey', columns: [t.groupId, t.userId] }),
    fk({ name: 'event_group_administrators_group_id_fkey', columns: [t.groupId], foreignColumns: [eventGroups.id] }),
    fk({ name: 'event_group_administrators_user_id_fkey', columns: [t.userId], foreignColumns: [users.id] }),
]);


/** イベント */
export const events = pgTable('events', {
    id: cuidId(),
    groupId: text('group_id').notNull(),
    name: text('name').notNull(),
    description: text('description'),
    place: text('place'),
    mapUrl: text('map_url'),
    allowVisitorListSharing: boolean('allow_visitor_list_sharing').notNull().default(false),
    publishedAt: timestamptz('published_at'),
    registrationEndsAt: timestamptz('registration_ends_at'),
    startsAt: timestamptz('starts_at'),
    endsAt: timestamptz('ends_at'),
    ownerId: text('owner_id').notNull(),
    ...timestamps(),
}, (t) => [
    fk({ name: 'events_group_id_fkey', columns: [t.groupId], foreignColumns: [eventGroups.id] }),
    fk({ name: 'events_owner_id_fkey', columns: [t.ownerId], foreignColumns: [users.id] }),
]);


/** イベント管理者 */
export const eventAdministrators = pgTable('event_administrators', {
    eventId: text('event_id').notNull(),
    userId: text('user_id').notNull(),
    ...timestamps(),
}, (t) => [
    primaryKey({ name: 'event_administrators_pkey', columns: [t.eventId, t.userId] }),
    fk({ name: 'event_administrators_event_id_fkey', columns: [t.eventId], foreignColumns: [events.id] }),
    fk({ name: 'event_administrators_user_id_fkey', columns: [t.userId], foreignColumns: [users.id] }),
]);


/** イベント招待メール */
export const eventMails = pgTable('event_mails', {
    eventId: text('event_id').primaryKey(),
    title: text('title').notNull(),
    content: text('content'),
    custom: jsonb('custom'),
    ...timestamps(),
}, (t) => [
    fk({ name: 'event_mails_event_id_fkey', columns: [t.eventId], foreignColumns: [events.id] }),
]);


/** イベントごとのSMTP設定 */
export const eventSmtpSettings = pgTable('event_smtp_settings', {
    eventId: text('event_id').primaryKey(),
    host: text('host').notNull(),
    port: integer('port').notNull(),
    secure: boolean('secure').notNull().default(true),
    user: text('user').notNull(),
    password: text('password').notNull(),
    fromName: text('from_name'),
    fromEmail: text('from_email'),
    ...timestamps(),
}, (t) => [
    fk({ name: 'event_smtp_settings_event_id_fkey', columns: [t.eventId], foreignColumns: [events.id] }),
]);


/** Gmail連携（ユーザーごとに1つ） */
export const gmailConnections = pgTable('gmail_connections', {
    userId: text('user_id').primaryKey(),
    /** GoogleアカウントのID（メールアドレスは変わり得るため、同じアカウントかどうかはこの値で判定する） */
    googleAccountId: text('google_account_id').notNull(),
    email: text('email').notNull(),
    /** リフレッシュトークン（`src/lib/encryption.ts` で暗号化した値） */
    refreshToken: text('refresh_token').notNull(),
    connectedAt: timestamptz('connected_at').notNull(),
    /** 失効（Google側での取り消しなど）を検出した日時 */
    invalidatedAt: timestamptz('invalidated_at'),
    ...timestamps(),
}, (t) => [
    foreignKey({ name: 'gmail_connections_user_id_fkey', columns: [t.userId], foreignColumns: [users.id] })
        .onDelete('cascade').onUpdate('cascade'),
]);


/**
 * イベントのメールの送信元とするGmail（SMTP設定より優先する）。
 *
 * 連携が解除されても、黙って別の送信元に切り替わらないよう、設定は残す。
 */
export const eventGmailSettings = pgTable('event_gmail_settings', {
    eventId: text('event_id').primaryKey(),
    /** Gmailを連携した管理者 */
    userId: text('user_id').notNull(),
    /** 設定した時点で連携していたGoogleアカウントのID */
    googleAccountId: text('google_account_id').notNull(),
    fromName: text('from_name'),
    ...timestamps(),
}, (t) => [
    fk({ name: 'event_gmail_settings_event_id_fkey', columns: [t.eventId], foreignColumns: [events.id] }),
    fk({ name: 'event_gmail_settings_user_id_fkey', columns: [t.userId], foreignColumns: [users.id] }),
]);


/** アンケート */
export const surveys = pgTable('surveys', {
    id: cuidId(),
    eventId: text('event_id').notNull(),
    type: surveyType('type').notNull(),
    data: jsonb('data').notNull(),
    ...timestamps(),
}, (t) => [
    fk({ name: 'surveys_event_id_fkey', columns: [t.eventId], foreignColumns: [events.id] }),
]);


/** アンケート回答 */
export const surveyResponses = pgTable('survey_responses', {
    surveyId: text('survey_id').notNull(),
    userId: text('user_id').notNull(),
    data: jsonb('data').notNull(),
    ...timestamps(),
}, (t) => [
    primaryKey({ name: 'survey_responses_pkey', columns: [t.surveyId, t.userId] }),
    fk({ name: 'survey_responses_survey_id_fkey', columns: [t.surveyId], foreignColumns: [surveys.id] }),
    fk({ name: 'survey_responses_user_id_fkey', columns: [t.userId], foreignColumns: [users.id] }),
]);


/** 出欠情報兼メール送信管理 */
export const attendances = pgTable('attendances', {
    eventId: text('event_id').notNull(),
    userId: text('user_id').notNull(),
    secret: text('secret').notNull().$defaultFn(() => cuid()),
    isMailOpened: boolean('is_mail_opened').notNull().default(false),
    /** 最後にメールが不達（送信先サーバーから恒久的なエラーで拒否）となった日時 */
    deliveryFailedAt: timestamptz('delivery_failed_at'),
    /** 不達時に送信先サーバーから返されたエラー */
    deliveryError: text('delivery_error'),
    attendance: attendanceType('attendance'),
    comment: text('comment'),
    ...timestamps(),
}, (t) => [
    primaryKey({ name: 'attendances_pkey', columns: [t.eventId, t.userId] }),
    uniqueIndex('attendances_secret_key').on(t.secret),
    fk({ name: 'attendances_event_id_fkey', columns: [t.eventId], foreignColumns: [events.id] }),
    fk({ name: 'attendances_user_id_fkey', columns: [t.userId], foreignColumns: [users.id] }),
]);


/** 出欠回答の変更履歴 */
export const attendanceHistories = pgTable('attendance_histories', {
    id: cuidId(),
    eventId: text('event_id').notNull(),
    userId: text('user_id').notNull(),
    attendance: attendanceType('attendance'),
    comment: text('comment'),
    /** 回答の経路（mail: メール内のボタン、web: Webページ、register: 当日の参加登録） */
    source: text('source').notNull(),
    createdAt: createdAt(),
}, (t) => [
    index('attendance_histories_event_id_user_id_created_at_idx').on(t.eventId, t.userId, t.createdAt),
    foreignKey({
        name: 'attendance_histories_event_id_user_id_fkey',
        columns: [t.eventId, t.userId],
        foreignColumns: [attendances.eventId, attendances.userId],
    }).onDelete('cascade').onUpdate('cascade'),
]);


/** 来場情報 */
export const receptions = pgTable('receptions', {
    eventId: text('event_id').notNull(),
    visitorId: text('visitor_id').notNull(),
    isRecepted: boolean('is_recepted').notNull().default(false),
    ...timestamps(),
}, (t) => [
    primaryKey({ name: 'receptions_pkey', columns: [t.eventId, t.visitorId] }),
    fk({ name: 'receptions_event_id_fkey', columns: [t.eventId], foreignColumns: [events.id] }),
    fk({ name: 'receptions_visitor_id_fkey', columns: [t.visitorId], foreignColumns: [users.id] }),
]);


/** 料金徴収情報 */
export const eventFees = pgTable('event_fees', {
    eventId: text('event_id').notNull(),
    visitorId: text('visitor_id').notNull(),
    amount: integer('amount').notNull(),
    receipted: integer('receipted').notNull().default(0),
    ...timestamps(),
}, (t) => [
    primaryKey({ name: 'event_fees_pkey', columns: [t.eventId, t.visitorId] }),
    fk({ name: 'event_fees_event_id_fkey', columns: [t.eventId], foreignColumns: [events.id] }),
    fk({ name: 'event_fees_visitor_id_fkey', columns: [t.visitorId], foreignColumns: [users.id] }),
]);


/** 一斉送信メール */
export const massMails = pgTable('mass_mails', {
    id: cuidId(),
    eventId: text('event_id').notNull(),
    administratorId: text('administrator_id').notNull(),
    title: text('title').notNull(),
    content: text('content').notNull(),
    sentAt: timestamptz('sent_at').notNull().default(sql`CURRENT_TIMESTAMP`),
    ...timestamps(),
}, (t) => [
    fk({ name: 'mass_mails_event_id_fkey', columns: [t.eventId], foreignColumns: [events.id] }),
    fk({ name: 'mass_mails_administrator_id_fkey', columns: [t.administratorId], foreignColumns: [users.id] }),
]);


/** 一斉送信メール送信管理 */
export const massMailTargets = pgTable('mass_mail_targets', {
    mailId: text('mail_id').notNull(),
    targetId: text('target_id').notNull(),
    secret: text('secret').notNull().$defaultFn(() => cuid()),
    isMailOpened: boolean('is_mail_opened').notNull().default(false),
    ...timestamps(),
}, (t) => [
    primaryKey({ name: 'mass_mail_targets_pkey', columns: [t.mailId, t.targetId] }),
    fk({ name: 'mass_mail_targets_mail_id_fkey', columns: [t.mailId], foreignColumns: [massMails.id] }),
    fk({ name: 'mass_mail_targets_target_id_fkey', columns: [t.targetId], foreignColumns: [users.id] }),
]);


/** ダイレクトメール（参加者と管理者の間でやり取りする、参加者ごとのメール） */
export const directMails = pgTable('direct_mails', {
    id: cuidId(),
    eventId: text('event_id').notNull(),
    /** やり取りの相手の参加者 */
    userId: text('user_id').notNull(),
    /** 参加者から受信したメールか（`false` なら管理者が送信したメール） */
    isReceived: boolean('is_received').notNull().default(false),
    /** 送信した管理者（受信したメールの場合や、管理者のユーザーが削除された場合はnull） */
    administratorId: text('administrator_id'),
    title: text('title').notNull(),
    content: text('content'),
    /** 管理者宛の場合はnull */
    secret: text('secret').$defaultFn(() => cuid()),
    /** 宛先の相手が開封したか（受信したメールの場合は、いずれかの管理者が読んだか） */
    isMailOpened: boolean('is_mail_opened').notNull().default(false),
    referenceId: text('reference_id'),
    /** 受信したメールの差出人のアドレス（偽装できる） */
    senderEmail: text('sender_email'),
    /** 受信したメールの差出人が、受信時に登録されていた参加者のアドレスと一致したか */
    isSenderMatched: boolean('is_sender_matched'),
    /** 受信したメールの添付ファイルの名前（ファイル自体は保存しない） */
    attachmentNames: text('attachment_names').array().notNull().default(sql`ARRAY[]::TEXT[]`),
    /** 長すぎるため、受信したメールの一部だけを保存したか */
    isTruncated: boolean('is_truncated').notNull().default(false),
    /** 受信したメールのMessage-ID（返信を同じスレッドに表示させるために使用する） */
    messageId: text('message_id'),
    /** 受信したメールを二重に保存しないための値 */
    receivedKey: text('received_key'),
    /** 受信したメールを管理者へ転送するか（送信したメールの場合はnull） */
    forwarding: directMailForwarding('forwarding'),
    /** 作成日時は、受信したメールの場合はメールサーバーに届いた日時とする */
    ...timestamps(),
}, (t) => [
    uniqueIndex('direct_mails_reference_id_key').on(t.referenceId),
    uniqueIndex('direct_mails_received_key_key').on(t.receivedKey),
    index('direct_mails_event_id_user_id_created_at_idx').on(t.eventId, t.userId, t.createdAt),
    fk({ name: 'direct_mails_event_id_fkey', columns: [t.eventId], foreignColumns: [events.id] }),
    fk({ name: 'direct_mails_user_id_fkey', columns: [t.userId], foreignColumns: [users.id] }),
    foreignKey({ name: 'direct_mails_administrator_id_fkey', columns: [t.administratorId], foreignColumns: [users.id] })
        .onDelete('set null').onUpdate('cascade'),
    foreignKey({ name: 'direct_mails_reference_id_fkey', columns: [t.referenceId], foreignColumns: [t.id] })
        .onDelete('set null').onUpdate('cascade'),
]);


/** 参加者から受信したメールの、管理者ごとの転送状況 */
export const directMailForwards = pgTable('direct_mail_forwards', {
    id: cuidId(),
    mailId: text('mail_id').notNull(),
    /** 転送先の管理者 */
    userId: text('user_id').notNull(),
    attempts: integer('attempts').notNull().default(0),
    /** 次に送信してよい日時（送信中に他のプロセスが重複して送信しないよう、送信前に先の日時へ進める） */
    nextAttemptAt: timestamptz('next_attempt_at').notNull().default(sql`CURRENT_TIMESTAMP`),
    sentAt: timestamptz('sent_at'),
    /** 転送を諦めた日時 */
    failedAt: timestamptz('failed_at'),
    ...timestamps(),
}, (t) => [
    uniqueIndex('direct_mail_forwards_mail_id_user_id_key').on(t.mailId, t.userId),
    index('direct_mail_forwards_pending_idx').on(t.nextAttemptAt)
        .where(sql`${t.sentAt} IS NULL AND ${t.failedAt} IS NULL`),
    foreignKey({ name: 'direct_mail_forwards_mail_id_fkey', columns: [t.mailId], foreignColumns: [directMails.id] })
        .onDelete('cascade').onUpdate('cascade'),
    foreignKey({ name: 'direct_mail_forwards_user_id_fkey', columns: [t.userId], foreignColumns: [users.id] })
        .onDelete('cascade').onUpdate('cascade'),
]);


/** 参加者ごとの返信先アドレス（受信用アドレスの `+` の後に付ける識別子） */
export const participantReplyAddresses = pgTable('participant_reply_addresses', {
    eventId: text('event_id').notNull(),
    userId: text('user_id').notNull(),
    /** 推測できない識別子（出欠回答の秘密値とは無関係な値） */
    key: text('key').notNull(),
    ...timestamps(),
}, (t) => [
    primaryKey({ name: 'participant_reply_addresses_pkey', columns: [t.eventId, t.userId] }),
    uniqueIndex('participant_reply_addresses_key_key').on(t.key),
    fk({ name: 'participant_reply_addresses_event_id_fkey', columns: [t.eventId], foreignColumns: [events.id] }),
    fk({ name: 'participant_reply_addresses_user_id_fkey', columns: [t.userId], foreignColumns: [users.id] }),
]);


/** 受信用メールボックスを、どこまで確認したか */
export const inboundMailboxes = pgTable('inbound_mailboxes', {
    /** メールボックスを表す文字列（ユーザー名とIMAPサーバー） */
    id: text('id').primaryKey(),
    /** UIDVALIDITY（変わった場合は、UIDが振り直されているため最初から確認する） */
    uidValidity: bigint('uid_validity', { mode: 'number' }).notNull(),
    /** 確認を終えた最後のUID */
    lastUid: bigint('last_uid', { mode: 'number' }).notNull().default(0),
    ...timestamps(),
});


// リレーション（リレーショナルクエリで使用する）

export const usersRelations = relations(users, ({ many }) => ({
    groupOwnerships: many(eventGroups, { relationName: 'EventGroupOwner' }),
    groupManagements: many(eventGroupAdministrators),
    eventOwnerships: many(events, { relationName: 'EventOwner' }),
    eventManagements: many(eventAdministrators),
    surveyResponses: many(surveyResponses),
    attendances: many(attendances),
    receptions: many(receptions),
    feeReceipts: many(eventFees),
    sentMassMails: many(massMails),
    receivedMassMails: many(massMailTargets),
    administratorDirectMails: many(directMails, { relationName: 'DirectMailAdministrator' }),
    userDirectMails: many(directMails, { relationName: 'DirectMailUser' }),
    passkeys: many(passkeys),
}));

export const passkeysRelations = relations(passkeys, ({ one }) => ({
    user: one(users, { fields: [passkeys.userId], references: [users.id] }),
}));

export const eventGroupsRelations = relations(eventGroups, ({ one, many }) => ({
    owner: one(users, { fields: [eventGroups.ownerId], references: [users.id], relationName: 'EventGroupOwner' }),
    administrators: many(eventGroupAdministrators),
    events: many(events),
}));

export const eventGroupAdministratorsRelations = relations(eventGroupAdministrators, ({ one }) => ({
    group: one(eventGroups, { fields: [eventGroupAdministrators.groupId], references: [eventGroups.id] }),
    user: one(users, { fields: [eventGroupAdministrators.userId], references: [users.id] }),
}));

export const eventsRelations = relations(events, ({ one, many }) => ({
    group: one(eventGroups, { fields: [events.groupId], references: [eventGroups.id] }),
    owner: one(users, { fields: [events.ownerId], references: [users.id], relationName: 'EventOwner' }),
    administrators: many(eventAdministrators),
    surveys: many(surveys),
    attendances: many(attendances),
    receptions: many(receptions),
    feeReceipts: many(eventFees),
    eventMail: one(eventMails),
    smtpSetting: one(eventSmtpSettings),
    massMails: many(massMails),
    directMails: many(directMails),
}));

export const eventAdministratorsRelations = relations(eventAdministrators, ({ one }) => ({
    event: one(events, { fields: [eventAdministrators.eventId], references: [events.id] }),
    user: one(users, { fields: [eventAdministrators.userId], references: [users.id] }),
}));

export const eventMailsRelations = relations(eventMails, ({ one }) => ({
    event: one(events, { fields: [eventMails.eventId], references: [events.id] }),
}));

export const eventSmtpSettingsRelations = relations(eventSmtpSettings, ({ one }) => ({
    event: one(events, { fields: [eventSmtpSettings.eventId], references: [events.id] }),
}));

export const surveysRelations = relations(surveys, ({ one, many }) => ({
    event: one(events, { fields: [surveys.eventId], references: [events.id] }),
    responses: many(surveyResponses),
}));

export const surveyResponsesRelations = relations(surveyResponses, ({ one }) => ({
    survey: one(surveys, { fields: [surveyResponses.surveyId], references: [surveys.id] }),
    user: one(users, { fields: [surveyResponses.userId], references: [users.id] }),
}));

export const attendancesRelations = relations(attendances, ({ one, many }) => ({
    event: one(events, { fields: [attendances.eventId], references: [events.id] }),
    user: one(users, { fields: [attendances.userId], references: [users.id] }),
    histories: many(attendanceHistories),
}));

export const attendanceHistoriesRelations = relations(attendanceHistories, ({ one }) => ({
    attendanceRecord: one(attendances, {
        fields: [attendanceHistories.eventId, attendanceHistories.userId],
        references: [attendances.eventId, attendances.userId],
    }),
}));

export const receptionsRelations = relations(receptions, ({ one }) => ({
    event: one(events, { fields: [receptions.eventId], references: [events.id] }),
    visitor: one(users, { fields: [receptions.visitorId], references: [users.id] }),
}));

export const eventFeesRelations = relations(eventFees, ({ one }) => ({
    event: one(events, { fields: [eventFees.eventId], references: [events.id] }),
    visitor: one(users, { fields: [eventFees.visitorId], references: [users.id] }),
}));

export const massMailsRelations = relations(massMails, ({ one, many }) => ({
    event: one(events, { fields: [massMails.eventId], references: [events.id] }),
    administrator: one(users, { fields: [massMails.administratorId], references: [users.id] }),
    targets: many(massMailTargets),
}));

export const massMailTargetsRelations = relations(massMailTargets, ({ one }) => ({
    mail: one(massMails, { fields: [massMailTargets.mailId], references: [massMails.id] }),
    target: one(users, { fields: [massMailTargets.targetId], references: [users.id] }),
}));

export const directMailsRelations = relations(directMails, ({ one, many }) => ({
    event: one(events, { fields: [directMails.eventId], references: [events.id] }),
    user: one(users, { fields: [directMails.userId], references: [users.id], relationName: 'DirectMailUser' }),
    administrator: one(users, {
        fields: [directMails.administratorId],
        references: [users.id],
        relationName: 'DirectMailAdministrator',
    }),
    reference: one(directMails, {
        fields: [directMails.referenceId],
        references: [directMails.id],
        relationName: 'DirectMailReference',
    }),
    forwards: many(directMailForwards),
}));

export const directMailForwardsRelations = relations(directMailForwards, ({ one }) => ({
    mail: one(directMails, { fields: [directMailForwards.mailId], references: [directMails.id] }),
    user: one(users, { fields: [directMailForwards.userId], references: [users.id] }),
}));
