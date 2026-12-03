import { Injectable } from '@nestjs/common';
import { and, eq, isNull, sql } from 'drizzle-orm';
import {
  addDays, formatPeriod, monthPeriod, savingsRate, shiftMonth, todayLocal, weekPeriod, type LocalDate, type Period,
} from '@wallet/shared';
import { DbService } from '../db/db.service';
import { accounts, budgets, categories, households, weeklyReviews } from '../db/schema';

export const GROUPS = ['category', 'parent', 'account', 'user', 'item', 'why', 'occasion', 'forWhom', 'type'] as const;
export type GroupBy = (typeof GROUPS)[number];

export interface GroupRow {
  key: string | null;
  label: string;
  income: number;
  expense: number;
  count: number;
  /** For item groups: average amount per entry. */
  average?: number;
}

export interface Summary {
  period: Period & { label: string };
  totals: { income: number; expense: number; net: number; savingsRate: number; count: number };
  groupBy: GroupBy;
  groups: GroupRow[];
}

const GROUP_SQL: Record<GroupBy, { key: string; label: string; join: string }> = {
  category: { key: 't.category_id::text', label: "coalesce(c.name, 'Transfers')", join: 'left join categories c on c.id = t.category_id' },
  parent: { key: 'coalesce(c.parent_id, c.id)::text', label: "coalesce(p.name, c.name, 'Transfers')", join: 'left join categories c on c.id = t.category_id left join categories p on p.id = c.parent_id' },
  account: { key: 't.account_id::text', label: 'a.name', join: 'left join accounts a on a.id = t.account_id' },
  user: { key: 't.created_by::text', label: "coalesce(u.name, 'Unknown')", join: 'left join users u on u.id = t.created_by' },
  item: { key: 't.item_id::text', label: "coalesce(i.name, 'No item')", join: 'left join items i on i.id = t.item_id' },
  why: { key: 't.why', label: "coalesce(initcap(t.why), 'Not given')", join: '' },
  occasion: { key: 'lower(t.occasion)', label: "coalesce(min(t.occasion), 'No occasion')", join: '' },
  forWhom: { key: 'lower(t.for_whom)', label: "coalesce(min(t.for_whom), 'Not given')", join: '' },
  type: { key: 't.type::text', label: 'initcap(t.type::text)', join: '' },
};

@Injectable()
export class ReportsService {
  constructor(private readonly dbs: DbService) {}

  async household(householdId: string) {
    const [h] = await this.dbs.db.select().from(households).where(eq(households.id, householdId));
    return h;
  }

  /** Totals and groups for any range (FR-RPT-1, FR-RPT-2). Transfers count in neither income nor expense. */
  async summary(householdId: string, period: Period, groupBy: GroupBy, filter: { categoryId?: string; itemId?: string } = {}): Promise<Summary> {
    const g = GROUP_SQL[groupBy];
    const extra = [
      filter.categoryId ? sql`and (t.category_id = ${filter.categoryId} or t.category_id in (select id from categories where parent_id = ${filter.categoryId}))` : sql``,
      filter.itemId ? sql`and t.item_id = ${filter.itemId}` : sql``,
    ];
    const typeFilter = groupBy === 'type' ? sql`` : sql`and t.type <> 'transfer'`;
    const rows = await this.dbs.db.execute<{ key: string | null; label: string; income: string; expense: string; count: string }>(sql`
      select ${sql.raw(g.key)} as key, ${sql.raw(groupBy === 'occasion' || groupBy === 'forWhom' ? g.label : `min(${g.label})`)} as label,
        coalesce(sum(case when t.type = 'income' then t.amount end), 0) as income,
        coalesce(sum(case when t.type = 'expense' then t.amount end), 0) as expense,
        count(*) as count
      from transactions t ${sql.raw(g.join)}
      where t.household_id = ${householdId} and t.deleted_at is null
        and t.local_date >= ${period.start} and t.local_date < ${period.end} ${typeFilter} ${extra[0]} ${extra[1]}
      group by 1 order by 4 desc, 3 desc`);
    const groups: GroupRow[] = rows.rows.map((r) => {
      const row: GroupRow = { key: r.key, label: r.label ?? 'Other', income: Number(r.income), expense: Number(r.expense), count: Number(r.count) };
      if (groupBy === 'item' && row.count) row.average = Math.round((row.expense + row.income) / row.count);
      return row;
    });
    const income = groups.reduce((s, x) => s + (groupBy === 'type' && x.key === 'transfer' ? 0 : x.income), 0);
    const expense = groups.reduce((s, x) => s + x.expense, 0);
    const count = groups.reduce((s, x) => s + x.count, 0);
    return {
      period: { ...period, label: formatPeriod(period) }, groupBy, groups,
      totals: { income, expense, net: income - expense, savingsRate: savingsRate(income, expense), count },
    };
  }

  /** Spending per category this period with the limit in effect (FR-DSH-2, FR-BUD-1). */
  async budgetsVsActual(householdId: string, period: Period) {
    const rows = await this.dbs.db.execute<{ category_id: string; name: string; spent: string; limit: string | null }>(sql`
      with lim as (
        select distinct on (b.category_id) b.category_id, b.limit
        from budgets b where b.household_id = ${householdId} and b.deleted_at is null and b.from_month <= ${period.start}
        order by b.category_id, b.from_month desc
      ), spent as (
        select t.category_id, sum(t.amount) as spent from transactions t
        where t.household_id = ${householdId} and t.deleted_at is null and t.type = 'expense'
          and t.local_date >= ${period.start} and t.local_date < ${period.end} group by 1
      )
      select c.id as category_id, c.name, coalesce(s.spent, 0) as spent, l.limit
      from categories c left join lim l on l.category_id = c.id left join spent s on s.category_id = c.id
      where c.household_id = ${householdId} and c.deleted_at is null and c.kind = 'expense' and (l.limit > 0 or s.spent > 0)`);
    return rows.rows.map((r) => ({ categoryId: r.category_id, name: r.name, spent: Number(r.spent), limit: r.limit === null ? null : Number(r.limit) }));
  }

  /** Month overview for Home (FR-DSH-1). */
  async overview(householdId: string, date: LocalDate) {
    const h = await this.household(householdId);
    const period = monthPeriod(date, h.monthStartDay);
    const s = await this.summary(householdId, period, 'type');
    const prev = await this.summary(householdId, shiftMonth(period, -1, h.monthStartDay), 'type');
    return { period: s.period, totals: s.totals, previous: prev.totals, budgets: await this.budgetsVsActual(householdId, period) };
  }

  /**
   * Monthly spending against budget, savings rate and net worth for the last
   * N months (FR-DSH-3, FR-DSH-4, FR-GOL-3).
   */
  async trends(householdId: string, months: number, today = todayLocal()) {
    const h = await this.household(householdId);
    const current = monthPeriod(today, h.monthStartDay);
    const periods: Period[] = [];
    for (let i = months - 1; i >= 0; i--) periods.push(shiftMonth(current, -i, h.monthStartDay));
    const first = periods[0].start;
    const monthly = await this.dbs.db.execute<{ start: string; income: string; expense: string }>(sql`
      select p.start, coalesce(sum(case when t.type = 'income' then t.amount end), 0) as income,
        coalesce(sum(case when t.type = 'expense' then t.amount end), 0) as expense
      from (select unnest(${sql.param(periods.map((p) => p.start))}::date[]) as start, unnest(${sql.param(periods.map((p) => p.end))}::date[]) as "end") p
      left join transactions t on t.household_id = ${householdId} and t.deleted_at is null and t.local_date >= p.start and t.local_date < p."end"
      group by p.start order by p.start`);
    const budgetRows = await this.dbs.db.select().from(budgets).where(and(eq(budgets.householdId, householdId), isNull(budgets.deletedAt)));
    const totalLimit = (start: string) => {
      const best = new Map<string, { from: string; limit: number }>();
      for (const b of budgetRows) {
        if (b.fromMonth > start) continue;
        const cur = best.get(b.categoryId);
        if (!cur || b.fromMonth > cur.from) best.set(b.categoryId, { from: b.fromMonth, limit: b.limit });
      }
      let sum = 0;
      for (const v of best.values()) sum += v.limit;
      return sum;
    };
    // Net worth at each month end: opening balances plus ledger effects up to that date.
    const accts = await this.dbs.db.select().from(accounts).where(and(eq(accounts.householdId, householdId), isNull(accounts.deletedAt)));
    const daily = await this.dbs.db.execute<{ d: string; account_id: string; delta: string }>(sql`
      select t.local_date as d, x.account_id, sum(x.delta) as delta from transactions t
      cross join lateral (values
        (t.account_id, case t.type when 'income' then t.amount else -t.amount end),
        (t.to_account_id, case when t.type = 'transfer' then t.amount else 0 end)
      ) as x(account_id, delta)
      where t.household_id = ${householdId} and t.deleted_at is null and x.account_id is not null
      group by 1, 2`);
    const opening = new Map(accts.map((a) => [a.id, a]));
    const netWorthAt = (end: string) => {
      let total = 0;
      for (const a of accts) if (a.openingDate < end) total += a.openingBalance;
      for (const r of daily.rows) {
        const a = opening.get(r.account_id);
        if (!a || r.d < a.openingDate || r.d >= end) continue;
        total += Number(r.delta);
      }
      return total;
    };
    const series = monthly.rows.map((r, i) => {
      const income = Number(r.income);
      const expense = Number(r.expense);
      return {
        start: periods[i].start, end: periods[i].end, label: formatPeriod(periods[i]), income, expense, net: income - expense,
        budget: totalLimit(periods[i].start), savingsRate: savingsRate(income, expense), netWorth: netWorthAt(periods[i].end),
      };
    });
    const top = await this.summary(householdId, { start: first, end: current.end }, 'parent');
    const totalExpense = top.totals.expense || 1;
    return {
      months: series,
      topCategories: top.groups.filter((g) => g.expense > 0).slice(0, 8).map((g) => ({ key: g.key, label: g.label, total: g.expense, share: Math.round((g.expense / totalExpense) * 100) })),
    };
  }

  /**
   * Weekly review (FR-HAB-3): this week against a usual week (average of the
   * previous 8), budgets to watch, untracked cash, one notable change.
   */
  async week(householdId: string, date: LocalDate) {
    const h = await this.household(householdId);
    const week = weekPeriod(date, h.weekStartDay);
    const usualFrom = addDays(week.start, -56);
    const rows = await this.dbs.db.execute<{ category_id: string | null; name: string | null; system: string | null; this_week: string; usual: string }>(sql`
      select t.category_id, min(c.name) as name, min(c.system) as system,
        coalesce(sum(case when t.local_date >= ${week.start} then t.amount end), 0) as this_week,
        coalesce(sum(case when t.local_date < ${week.start} then t.amount end), 0) / 8.0 as usual
      from transactions t left join categories c on c.id = t.category_id
      where t.household_id = ${householdId} and t.deleted_at is null and t.type = 'expense'
        and t.local_date >= ${usualFrom} and t.local_date < ${week.end}
      group by t.category_id`);
    const cats = rows.rows.map((r) => ({ categoryId: r.category_id, name: r.name ?? 'Other', system: r.system, thisWeek: Number(r.this_week), usual: Math.round(Number(r.usual)) }));
    const spent = cats.reduce((s, c) => s + c.thisWeek, 0);
    const usual = cats.reduce((s, c) => s + c.usual, 0);
    const untracked = cats.filter((c) => c.system === 'untracked').reduce((s, c) => s + c.thisWeek, 0);
    // The notable change: the biggest difference from usual, at least ৳ 200 and 25%.
    const notable = cats
      .filter((c) => c.system !== 'untracked')
      .map((c) => ({ ...c, diff: c.thisWeek - c.usual }))
      .filter((c) => Math.abs(c.diff) >= 20_000 && (c.usual === 0 || Math.abs(c.diff) / c.usual >= 0.25))
      .sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff))[0] ?? null;
    const month = monthPeriod(date, h.monthStartDay);
    const watch = (await this.budgetsVsActual(householdId, month)).filter((b) => b.limit && b.spent * 100 >= b.limit * 80);
    const [review] = await this.dbs.db.select().from(weeklyReviews).where(and(eq(weeklyReviews.householdId, householdId), eq(weeklyReviews.weekStart, week.start)));
    const [prevReview] = await this.dbs.db.select().from(weeklyReviews).where(and(eq(weeklyReviews.householdId, householdId), eq(weeklyReviews.weekStart, addDays(week.start, -7))));
    return {
      week, spent, usual, untracked, notable, watch,
      limitThisWeek: prevReview?.nextWeekLimit ?? null,
      categories: cats.filter((c) => c.thisWeek > 0).sort((a, b) => b.thisWeek - a.thisWeek),
      review: review ?? null,
    };
  }

  async saveReview(householdId: string, userId: string, weekStart: LocalDate, nextWeekLimit: number | null, note: string | null) {
    await this.dbs.db.insert(weeklyReviews).values({ householdId, weekStart, reviewedBy: userId, nextWeekLimit, note })
      .onConflictDoUpdate({ target: [weeklyReviews.householdId, weeklyReviews.weekStart], set: { reviewedBy: userId, reviewedAt: new Date().toISOString(), nextWeekLimit, note } });
  }

  async categoryNames(householdId: string): Promise<Map<string, string>> {
    const rows = await this.dbs.db.select({ id: categories.id, name: categories.name }).from(categories).where(eq(categories.householdId, householdId));
    return new Map(rows.map((r) => [r.id, r.name]));
  }
}
