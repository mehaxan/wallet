/**
 * Database schema (SRS section 6).
 *
 * Every household table carries: a client-generated UUID primary key,
 * household_id, created_at, updated_at, updated_by, deleted_at and rev.
 * `rev` comes from one global sequence and is bumped by a trigger on every
 * insert and update; clients sync with "everything with rev > my cursor".
 * Money is bigint poisha. Entries store the instant and the Asia/Dhaka date.
 */
import { sql } from 'drizzle-orm';
import {
  bigint, bigserial, boolean, check, date, index, integer, jsonb, pgEnum, pgSequence, pgTable, primaryKey, smallint,
  text, timestamp, uniqueIndex, uuid,
} from 'drizzle-orm/pg-core';
import type { FieldDef, FieldValues, Schedule, TemplateEntry, TotalRule } from '@wallet/shared';

export const walletRev = pgSequence('wallet_rev', { startWith: 1 });

const ts = (name: string) => timestamp(name, { withTimezone: true, mode: 'string' });
const money = (name: string) => bigint(name, { mode: 'number' });

/** Columns every synced household table has. */
const synced = () => ({
  id: uuid('id').primaryKey(),
  householdId: uuid('household_id').notNull().references(() => households.id),
  createdAt: ts('created_at').notNull().defaultNow(),
  updatedAt: ts('updated_at').notNull().defaultNow(),
  updatedBy: uuid('updated_by'),
  deletedAt: ts('deleted_at'),
  rev: bigint('rev', { mode: 'number' }).notNull().default(sql`nextval('wallet_rev')`),
});

export const roleEnum = pgEnum('role', ['owner', 'member']);
export const accountTypeEnum = pgEnum('account_type', ['cash', 'bank', 'mobile_wallet', 'debit_card', 'credit_card', 'savings', 'loan']);
export const categoryKindEnum = pgEnum('category_kind', ['expense', 'income']);
export const txnTypeEnum = pgEnum('txn_type', ['expense', 'income', 'transfer']);

export const households = pgTable('households', {
  id: uuid('id').primaryKey(),
  name: text('name').notNull(),
  currency: text('currency').notNull().default('BDT'),
  monthStartDay: smallint('month_start_day').notNull().default(1),
  weekStartDay: smallint('week_start_day').notNull().default(6),
  setupCompletedAt: ts('setup_completed_at'),
  createdAt: ts('created_at').notNull().defaultNow(),
  updatedAt: ts('updated_at').notNull().defaultNow(),
  updatedBy: uuid('updated_by'),
  deletedAt: ts('deleted_at'),
  rev: bigint('rev', { mode: 'number' }).notNull().default(sql`nextval('wallet_rev')`),
}, (t) => [
  check('month_start_day_range', sql`${t.monthStartDay} between 1 and 31`),
  check('week_start_day_range', sql`${t.weekStartDay} between 0 and 6`),
]);

export const users = pgTable('users', {
  id: uuid('id').primaryKey(),
  email: text('email').notNull(),
  name: text('name').notNull(),
  passwordHash: text('password_hash').notNull(),
  totpSecretEnc: text('totp_secret_enc'),
  totpPendingEnc: text('totp_pending_enc'),
  totpEnrolledAt: ts('totp_enrolled_at'),
  failedLogins: integer('failed_logins').notNull().default(0),
  lockedUntil: ts('locked_until'),
  createdAt: ts('created_at').notNull().defaultNow(),
  updatedAt: ts('updated_at').notNull().defaultNow(),
}, (t) => [uniqueIndex('users_email_lower').on(sql`lower(${t.email})`)]);

export const backupCodes = pgTable('backup_codes', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  codeHash: text('code_hash').notNull(),
  usedAt: ts('used_at'),
  createdAt: ts('created_at').notNull().defaultNow(),
}, (t) => [index('backup_codes_user').on(t.userId)]);

export const memberships = pgTable('memberships', {
  ...synced(),
  userId: uuid('user_id').notNull().references(() => users.id),
  role: roleEnum('role').notNull(),
}, (t) => [uniqueIndex('memberships_user').on(t.userId), index('memberships_household').on(t.householdId)]);

export const sessions = pgTable('sessions', {
  id: uuid('id').primaryKey(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  tokenHash: text('token_hash').notNull(),
  /** 'password' = signed in with password, 2FA still to do; 'full' = signed in. */
  stage: text('stage').notNull(),
  device: text('device').notNull().default(''),
  createdAt: ts('created_at').notNull().defaultNow(),
  lastSeenAt: ts('last_seen_at').notNull().defaultNow(),
  expiresAt: ts('expires_at').notNull(),
  revokedAt: ts('revoked_at'),
}, (t) => [uniqueIndex('sessions_token').on(t.tokenHash), index('sessions_user').on(t.userId)]);

export const trustedDevices = pgTable('trusted_devices', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  tokenHash: text('token_hash').notNull(),
  expiresAt: ts('expires_at').notNull(),
  createdAt: ts('created_at').notNull().defaultNow(),
}, (t) => [uniqueIndex('trusted_devices_token').on(t.tokenHash)]);

export const invites = pgTable('invites', {
  id: uuid('id').primaryKey(),
  householdId: uuid('household_id').notNull().references(() => households.id),
  /** 'invite' creates a new Member; 'reset' lets an existing user set a new password and authenticator. */
  kind: text('kind').notNull(),
  role: roleEnum('role').notNull().default('member'),
  forUserId: uuid('for_user_id').references(() => users.id),
  tokenHash: text('token_hash').notNull(),
  createdBy: uuid('created_by'),
  createdAt: ts('created_at').notNull().defaultNow(),
  expiresAt: ts('expires_at').notNull(),
  usedAt: ts('used_at'),
  revokedAt: ts('revoked_at'),
}, (t) => [uniqueIndex('invites_token').on(t.tokenHash)]);

export const accounts = pgTable('accounts', {
  ...synced(),
  name: text('name').notNull(),
  type: accountTypeEnum('type').notNull(),
  openingBalance: money('opening_balance').notNull().default(0),
  openingDate: date('opening_date', { mode: 'string' }).notNull(),
  archived: boolean('archived').notNull().default(false),
  sortOrder: integer('sort_order').notNull().default(0),
}, (t) => [index('accounts_household').on(t.householdId, t.rev)]);

export const categories = pgTable('categories', {
  ...synced(),
  parentId: uuid('parent_id'),
  name: text('name').notNull(),
  kind: categoryKindEnum('kind').notNull(),
  icon: text('icon').notNull().default('tag'),
  sortOrder: integer('sort_order').notNull().default(0),
  archived: boolean('archived').notNull().default(false),
  system: text('system'),
  fieldVersion: integer('field_version').notNull().default(0),
}, (t) => [index('categories_household').on(t.householdId, t.rev)]);

export const fieldSchemas = pgTable('field_schemas', {
  ...synced(),
  categoryId: uuid('category_id').notNull().references(() => categories.id),
  version: integer('version').notNull(),
  fields: jsonb('fields').$type<FieldDef[]>().notNull(),
  totalRule: jsonb('total_rule').$type<TotalRule>().notNull(),
}, (t) => [uniqueIndex('field_schemas_cat_version').on(t.categoryId, t.version), index('field_schemas_household').on(t.householdId, t.rev)]);

export const items = pgTable('items', {
  ...synced(),
  categoryId: uuid('category_id').notNull().references(() => categories.id),
  name: text('name').notNull(),
  unit: text('unit'),
  archived: boolean('archived').notNull().default(false),
}, (t) => [
  uniqueIndex('items_cat_name').on(t.categoryId, sql`lower(${t.name})`).where(sql`${t.deletedAt} is null`),
  index('items_household').on(t.householdId, t.rev),
]);

export const transactions = pgTable('transactions', {
  ...synced(),
  type: txnTypeEnum('type').notNull(),
  amount: money('amount').notNull(),
  occurredAt: ts('occurred_at').notNull(),
  localDate: date('local_date', { mode: 'string' }).notNull(),
  accountId: uuid('account_id').notNull().references(() => accounts.id),
  toAccountId: uuid('to_account_id').references(() => accounts.id),
  categoryId: uuid('category_id').references(() => categories.id),
  itemId: uuid('item_id').references(() => items.id),
  fields: jsonb('fields').$type<FieldValues>().notNull().default({}),
  fieldVersion: integer('field_version').notNull().default(0),
  why: text('why'),
  forWhom: text('for_whom'),
  occasion: text('occasion'),
  note: text('note'),
  tags: text('tags').array().notNull().default(sql`'{}'::text[]`),
  cartId: uuid('cart_id'),
  splitGroupId: uuid('split_group_id'),
  feeForId: uuid('fee_for_id'),
  templateId: uuid('template_id'),
  createdBy: uuid('created_by').notNull(),
}, (t) => [
  check('amount_positive', sql`${t.amount} > 0`),
  check('transfer_has_target', sql`(${t.type} = 'transfer') = (${t.toAccountId} is not null)`),
  index('transactions_household_rev').on(t.householdId, t.rev),
  index('transactions_household_date').on(t.householdId, t.localDate),
  index('transactions_category_date').on(t.householdId, t.categoryId, t.localDate),
  index('transactions_item').on(t.itemId),
  index('transactions_search').using('gin', sql`to_tsvector('simple', coalesce(${t.note}, '') || ' ' || coalesce(${t.fields}::text, '') || ' ' || coalesce(${t.occasion}, '') || ' ' || coalesce(${t.forWhom}, ''))`),
]);

export const templates = pgTable('templates', {
  ...synced(),
  name: text('name').notNull(),
  entries: jsonb('entries').$type<TemplateEntry[]>().notNull(),
  schedule: jsonb('schedule').$type<Schedule | null>(),
  autoPost: boolean('auto_post').notNull().default(false),
  handledThrough: date('handled_through', { mode: 'string' }),
  archived: boolean('archived').notNull().default(false),
}, (t) => [index('templates_household').on(t.householdId, t.rev)]);

export const budgets = pgTable('budgets', {
  ...synced(),
  categoryId: uuid('category_id').notNull().references(() => categories.id),
  fromMonth: date('from_month', { mode: 'string' }).notNull(),
  limit: money('limit').notNull(),
}, (t) => [
  uniqueIndex('budgets_cat_month').on(t.categoryId, t.fromMonth).where(sql`${t.deletedAt} is null`),
  index('budgets_household').on(t.householdId, t.rev),
]);

export const changeLog = pgTable('change_log', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  householdId: uuid('household_id').notNull().references(() => households.id),
  entity: text('entity').notNull(),
  entityId: uuid('entity_id').notNull(),
  action: text('action').notNull(),
  field: text('field'),
  oldValue: jsonb('old_value'),
  newValue: jsonb('new_value'),
  userId: uuid('user_id'),
  at: ts('at').notNull().defaultNow(),
  requestId: text('request_id'),
}, (t) => [index('change_log_entity').on(t.entityId, t.id), index('change_log_household').on(t.householdId, t.id)]);

export const idempotencyKeys = pgTable('idempotency_keys', {
  householdId: uuid('household_id').notNull(),
  key: text('key').notNull(),
  userId: uuid('user_id').notNull(),
  status: integer('status').notNull(),
  response: jsonb('response'),
  createdAt: ts('created_at').notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.householdId, t.key] })]);

export const pushSubscriptions = pgTable('push_subscriptions', {
  id: uuid('id').primaryKey(),
  householdId: uuid('household_id').notNull().references(() => households.id),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  endpoint: text('endpoint').notNull(),
  p256dh: text('p256dh').notNull(),
  auth: text('auth').notNull(),
  prefs: jsonb('prefs').$type<PushPrefs>().notNull(),
  createdAt: ts('created_at').notNull().defaultNow(),
  lastSentAt: ts('last_sent_at'),
}, (t) => [uniqueIndex('push_endpoint').on(t.endpoint)]);

export interface PushPrefs {
  dailyNudge: boolean;
  /** "HH:MM" Asia/Dhaka. */
  dailyTime: string;
  budgetAlerts: boolean;
  bills: boolean;
  weeklyReview: boolean;
}

export const notificationsSent = pgTable('notifications_sent', {
  householdId: uuid('household_id').notNull(),
  key: text('key').notNull(),
  sentAt: ts('sent_at').notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.householdId, t.key] })]);

export const weeklyReviews = pgTable('weekly_reviews', {
  householdId: uuid('household_id').notNull().references(() => households.id),
  weekStart: date('week_start', { mode: 'string' }).notNull(),
  reviewedBy: uuid('reviewed_by').notNull(),
  reviewedAt: ts('reviewed_at').notNull().defaultNow(),
  nextWeekLimit: money('next_week_limit'),
  note: text('note'),
}, (t) => [primaryKey({ columns: [t.householdId, t.weekStart] })]);

export const backupRuns = pgTable('backup_runs', {
  id: uuid('id').primaryKey().defaultRandom(),
  startedAt: ts('started_at').notNull().defaultNow(),
  finishedAt: ts('finished_at'),
  status: text('status').notNull(),
  fileName: text('file_name'),
  sizeBytes: bigint('size_bytes', { mode: 'number' }),
  error: text('error'),
});

/** Tables that sync to clients and so must follow the section 6 rules. */
export const SYNCED_TABLES = { memberships, accounts, categories, fieldSchemas, items, transactions, templates, budgets } as const;
