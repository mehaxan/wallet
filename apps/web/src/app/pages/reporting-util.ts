import { limitFor, spendByCategory, type Budget, type Category, type Period, type Transaction } from '@wallet/shared';

export interface BudgetLine {
  category: Category;
  /** Own spending plus all children's. */
  spent: number;
  /** The limit set on this category, or for a group without its own, the sum of its children's. */
  limit: number | null;
  /** True when a group's limit is the sum of its children's; `spent` then counts only those children. */
  derived?: boolean;
  children: BudgetLine[];
}

/** Expense per category with children rolled up into their parent. */
export function rolledSpend(categories: readonly Category[], txns: readonly Transaction[], period: Period): Map<string, number> {
  const own = spendByCategory(txns, period);
  const byId = new Map(categories.map((c) => [c.id, c]));
  const out = new Map<string, number>();
  for (const [id, v] of own) {
    let c = byId.get(id);
    while (c) {
      out.set(c.id, (out.get(c.id) ?? 0) + v);
      c = c.parentId ? byId.get(c.parentId) : undefined;
    }
  }
  return out;
}

/** Expense groups with their children, spent and limits for a budget month (FR-BUD-1). */
export function budgetLines(categories: readonly Category[], budgets: readonly Budget[], spent: Map<string, number>, periodStart: string): BudgetLine[] {
  const expense = categories.filter((c) => c.kind === 'expense' && !c.archived);
  const line = (c: Category): BudgetLine => ({ category: c, spent: spent.get(c.id) ?? 0, limit: limitFor(budgets, c.id, periodStart)?.limit ?? null, children: [] });
  return expense
    .filter((c) => !c.parentId)
    .map((g) => {
      const l = line(g);
      l.children = expense.filter((c) => c.parentId === g.id).map(line);
      if (l.limit === null) {
        const limited = l.children.filter((c) => c.limit);
        const sum = limited.reduce((s, c) => s + (c.limit ?? 0), 0);
        if (sum > 0) {
          // Compare like with like: spending in the budgeted children against their limits.
          l.limit = sum;
          l.spent = limited.reduce((s, c) => s + c.spent, 0);
          l.derived = true;
        }
      }
      return l;
    });
}

/** Every line (groups and children) that has a limit and is at or past 80%. */
export function nearLimit(lines: BudgetLine[]): BudgetLine[] {
  const all = lines.flatMap((g) => (g.children.some((c) => c.limit) ? g.children : [g]));
  return all.filter((l) => l.limit && l.spent * 100 >= l.limit * 80).sort((a, b) => b.spent / (b.limit || 1) - a.spent / (a.limit || 1));
}

/** Read/write a small JSON cache in localStorage (last report results for offline viewing). */
export function cacheGet<T>(key: string): T | null {
  try {
    const v = localStorage.getItem(key);
    return v ? (JSON.parse(v) as T) : null;
  } catch {
    return null;
  }
}

export function cacheSet(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // storage full: skip the cache
  }
}
