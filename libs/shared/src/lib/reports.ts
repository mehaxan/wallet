/**
 * Ledger calculations shared by the server and the offline client.
 * Balances are always derived, never stored (D36).
 */
import { inPeriod, type LocalDate, type Period } from './dates';
import type { Poisha } from './money';
import type { Account, Budget, Transaction, Uuid } from './types';

type Txn = Pick<Transaction, 'type' | 'amount' | 'accountId' | 'toAccountId' | 'localDate' | 'deletedAt' | 'categoryId'>;

function live<T extends { deletedAt: string | null }>(rows: readonly T[]): T[] {
  return rows.filter((r) => !r.deletedAt);
}

/** The effect of one entry on one account, in poisha. */
export function effectOn(accountId: Uuid, t: Txn): Poisha {
  if (t.type === 'income') return t.accountId === accountId ? t.amount : 0;
  if (t.type === 'expense') return t.accountId === accountId ? -t.amount : 0;
  let e = 0;
  if (t.accountId === accountId) e -= t.amount;
  if (t.toAccountId === accountId) e += t.amount;
  return e;
}

/**
 * Balance of an account at the end of `asOf` (inclusive), or now. Entries
 * dated before the opening date are not counted: the opening balance already
 * includes them.
 */
export function accountBalance(account: Pick<Account, 'id' | 'openingBalance' | 'openingDate'>, txns: readonly Txn[], asOf?: LocalDate): Poisha {
  let b = account.openingBalance;
  for (const t of live(txns)) {
    if (t.localDate < account.openingDate) continue;
    if (asOf && t.localDate > asOf) continue;
    b += effectOn(account.id, t);
  }
  return b;
}

export function balances(accounts: readonly Account[], txns: readonly Txn[], asOf?: LocalDate): Map<Uuid, Poisha> {
  const out = new Map<Uuid, Poisha>();
  for (const a of accounts) out.set(a.id, a.openingBalance);
  const byId = new Map(accounts.map((a) => [a.id, a]));
  for (const t of live(txns)) {
    if (asOf && t.localDate > asOf) continue;
    for (const id of [t.accountId, t.toAccountId]) {
      if (!id) continue;
      const a = byId.get(id);
      if (!a || t.localDate < a.openingDate) continue;
      if (id === t.toAccountId && id === t.accountId) continue;
      out.set(id, (out.get(id) ?? 0) + effectOn(id, t));
    }
  }
  return out;
}

/** Net worth: all balances, credit cards counting as negative (D31). */
export function netWorth(accounts: readonly Account[], txns: readonly Txn[], asOf?: LocalDate): Poisha {
  let total = 0;
  for (const v of balances(accounts.filter((a) => !a.deletedAt), txns, asOf).values()) total += v;
  return total;
}

export interface PeriodSummary {
  income: Poisha;
  expense: Poisha;
  net: Poisha;
  /** Saved as a whole-number share of income (0 when there was no income). */
  savingsRate: number;
}

export function summarize(txns: readonly Txn[], period: Period): PeriodSummary {
  let income = 0;
  let expense = 0;
  for (const t of live(txns)) {
    if (!inPeriod(t.localDate, period)) continue;
    if (t.type === 'income') income += t.amount;
    else if (t.type === 'expense') expense += t.amount;
  }
  const net = income - expense;
  return { income, expense, net, savingsRate: savingsRate(income, expense) };
}

export function savingsRate(income: Poisha, expense: Poisha): number {
  if (income <= 0) return 0;
  return Math.round(((income - expense) / income) * 100);
}

/** Expense per category in a period. */
export function spendByCategory(txns: readonly Txn[], period: Period): Map<Uuid, Poisha> {
  const out = new Map<Uuid, Poisha>();
  for (const t of live(txns)) {
    if (t.type !== 'expense' || !t.categoryId || !inPeriod(t.localDate, period)) continue;
    out.set(t.categoryId, (out.get(t.categoryId) ?? 0) + t.amount);
  }
  return out;
}

export type BudgetState = 'ok' | 'warning' | 'over';

/** Near limit from 80%, over above 100% (FR-BUD-2 thresholds). */
export function budgetState(spent: Poisha, limit: Poisha): BudgetState {
  if (limit <= 0) return spent > 0 ? 'over' : 'ok';
  if (spent > limit) return 'over';
  if (spent * 100 >= limit * 80) return 'warning';
  return 'ok';
}

export const BUDGET_STATE_LABEL: Record<BudgetState, string> = { ok: 'On track', warning: 'Near limit', over: 'Over' };

/** The limit in effect for a category in the month starting `periodStart`. */
export function limitFor(budgets: readonly Budget[], categoryId: Uuid, periodStart: LocalDate): Budget | null {
  let best: Budget | null = null;
  for (const b of budgets) {
    if (b.deletedAt || b.categoryId !== categoryId || b.fromMonth > periodStart) continue;
    if (!best || b.fromMonth > best.fromMonth) best = b;
  }
  return best && best.limit > 0 ? best : null;
}
