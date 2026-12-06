/**
 * Wire types shared by the API and the web app. Amounts are poisha, dates are
 * Asia/Dhaka local dates (YYYY-MM-DD), instants are ISO strings.
 */
import type { FieldDef, FieldValues, TotalRule } from './fields';
import type { LocalDate } from './dates';
import type { Poisha } from './money';

export type Uuid = string;
export type Role = 'owner' | 'member';

/** Columns every synced row carries (SRS section 6). */
export interface SyncedRow {
  id: Uuid;
  rev: number;
  createdAt: string;
  updatedAt: string;
  updatedBy: Uuid | null;
  deletedAt: string | null;
}

export interface Household extends SyncedRow {
  name: string;
  currency: 'BDT';
  monthStartDay: number;
  weekStartDay: number;
  setupCompletedAt: string | null;
}

export interface Member {
  userId: Uuid;
  name: string;
  email: string;
  role: Role;
  joinedAt: string;
}

export const ACCOUNT_TYPES = ['cash', 'bank', 'mobile_wallet', 'debit_card', 'credit_card', 'savings', 'loan'] as const;
export type AccountType = (typeof ACCOUNT_TYPES)[number];

export const ACCOUNT_TYPE_LABELS: Record<AccountType, string> = {
  cash: 'Cash',
  bank: 'Bank account',
  mobile_wallet: 'Mobile wallet',
  debit_card: 'Debit card',
  credit_card: 'Credit card',
  savings: 'Savings / DPS',
  loan: 'Loan or due',
};

/** Account types money is kept in; loans are managed on their own screen (FR-ACC-5). */
export const MONEY_ACCOUNT_TYPES = ACCOUNT_TYPES.filter((t) => t !== 'loan');

/** A credit card balance is what is owed: a liability (D31). */
export function isLiability(type: AccountType): boolean {
  return type === 'credit_card';
}

/**
 * A loan or due with one person or shop (FR-ACC-5). Its balance is signed:
 * positive = they owe you, negative = you owe them. Lending and repayments
 * are transfers; buying on credit is an expense paid from the loan.
 */
export function isLoan(type: AccountType): boolean {
  return type === 'loan';
}

export interface Account extends SyncedRow {
  name: string;
  type: AccountType;
  openingBalance: Poisha;
  openingDate: LocalDate;
  archived: boolean;
  sortOrder: number;
}

export type CategoryKind = 'expense' | 'income';
/** Categories the app itself relies on; they cannot be archived or merged away. */
export type SystemCategory = 'untracked' | 'fees' | 'savings';

export interface Category extends SyncedRow {
  parentId: Uuid | null;
  name: string;
  kind: CategoryKind;
  icon: string;
  sortOrder: number;
  archived: boolean;
  system: SystemCategory | null;
  /** Current field schema version (0 = no fields). */
  fieldVersion: number;
}

export interface FieldSchemaVersion extends SyncedRow {
  categoryId: Uuid;
  version: number;
  fields: FieldDef[];
  totalRule: TotalRule;
}

export interface Item extends SyncedRow {
  categoryId: Uuid;
  name: string;
  unit: string | null;
  archived: boolean;
}

export const TXN_TYPES = ['expense', 'income', 'transfer'] as const;
export type TxnType = (typeof TXN_TYPES)[number];

export const WHY_OPTIONS = ['need', 'want', 'emergency', 'gift', 'planned'] as const;
export type Why = (typeof WHY_OPTIONS)[number];

export interface Transaction extends SyncedRow {
  type: TxnType;
  amount: Poisha;
  occurredAt: string;
  localDate: LocalDate;
  accountId: Uuid;
  /** Transfers only. */
  toAccountId: Uuid | null;
  categoryId: Uuid | null;
  itemId: Uuid | null;
  fields: FieldValues;
  fieldVersion: number;
  why: Why | null;
  forWhom: string | null;
  occasion: string | null;
  note: string | null;
  tags: string[];
  /** Lines saved together share a cart id so one Undo removes them all (D32). */
  cartId: Uuid | null;
  /** Parts of a split payment share a group id (FR-TXN-7). */
  splitGroupId: Uuid | null;
  /** A transfer fee expense points at its transfer (D34). */
  feeForId: Uuid | null;
  templateId: Uuid | null;
  createdBy: Uuid;
}

export interface TemplateEntry {
  type: TxnType;
  amount: Poisha;
  accountId: Uuid | null;
  toAccountId: Uuid | null;
  categoryId: Uuid | null;
  itemId: Uuid | null;
  fields: FieldValues;
  note: string | null;
}

export type ScheduleFreq = 'weekly' | 'monthly' | 'every_n_days';

export interface Schedule {
  freq: ScheduleFreq;
  /** weekly: 0–6 (Sunday = 0). */
  weekday?: number;
  /** monthly: 1–31; 31 means the last day of shorter months. */
  day?: number;
  /** every_n_days: N. */
  everyDays?: number;
  /** First date the schedule applies to. */
  startDate: LocalDate;
}

export interface Template extends SyncedRow {
  name: string;
  entries: TemplateEntry[];
  schedule: Schedule | null;
  autoPost: boolean;
  /** Last scheduled date that was posted or skipped. */
  handledThrough: LocalDate | null;
  archived: boolean;
}

/** A monthly limit for a category, in effect from `fromMonth` until a later row. */
export interface Budget extends SyncedRow {
  categoryId: Uuid;
  /** Start date of the budget month it takes effect from. */
  fromMonth: LocalDate;
  limit: Poisha;
}

export interface SyncChanges {
  rev: number;
  household: Household | null;
  members: Member[];
  accounts: Account[];
  categories: Category[];
  fieldSchemas: FieldSchemaVersion[];
  items: Item[];
  transactions: Transaction[];
  templates: Template[];
  budgets: Budget[];
  /** True when this is a full snapshot (since = 0) rather than a delta. */
  full: boolean;
}

export interface Me {
  user: { id: Uuid; name: string; email: string; totpEnrolled: boolean };
  household: { id: Uuid; name: string; role: Role; setupCompleted: boolean } | null;
  sessionId: Uuid;
}

export interface VersionInfo {
  version: string;
  sha: string;
  builtAt: string;
}

export interface HealthInfo extends VersionInfo {
  status: 'ok' | 'degraded';
  db: { reachable: boolean; migrations: 'up-to-date' | 'pending' | 'unknown' };
}

export interface ChangeLogEntry {
  id: number;
  entity: string;
  entityId: Uuid;
  action: 'create' | 'update' | 'delete' | 'restore';
  field: string | null;
  oldValue: unknown;
  newValue: unknown;
  userId: Uuid | null;
  userName: string | null;
  at: string;
}

export interface SessionInfo {
  id: Uuid;
  device: string;
  createdAt: string;
  lastSeenAt: string;
  trustedUntil: string | null;
  current: boolean;
}

export interface InviteInfo {
  id: Uuid;
  kind: 'invite' | 'reset';
  role: Role;
  forUserId: Uuid | null;
  expiresAt: string;
  createdAt: string;
}

/** Errors the API returns as JSON: { error: { code, message, details? } }. */
export interface ApiErrorBody {
  error: { code: string; message: string; details?: unknown };
}

export const MIN_PASSWORD_LENGTH = 12;
