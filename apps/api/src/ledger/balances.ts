import { sql } from 'drizzle-orm';
import type { DbOrTx } from '../db/db.service';

/**
 * Every account's balance, derived from the opening balance and the ledger
 * (D36). Entries dated before an account's opening date are already part of
 * the opening balance and are not counted. `asOf` is inclusive.
 */
export async function accountBalances(db: DbOrTx, householdId: string, asOf?: string): Promise<Map<string, number>> {
  const dateCond = asOf ? sql`and t.local_date <= ${asOf}` : sql``;
  const res = await db.execute<{ id: string; balance: string | number }>(sql`
    select a.id, a.opening_balance + coalesce((
      select sum(case
        when t.type = 'income' and t.account_id = a.id then t.amount
        when t.type = 'expense' and t.account_id = a.id then -t.amount
        when t.type = 'transfer' and t.account_id = a.id and t.to_account_id <> a.id then -t.amount
        when t.type = 'transfer' and t.to_account_id = a.id and t.account_id <> a.id then t.amount
        else 0 end)
      from transactions t
      where t.household_id = a.household_id and t.deleted_at is null
        and (t.account_id = a.id or t.to_account_id = a.id)
        and t.local_date >= a.opening_date ${dateCond}
    ), 0) as balance
    from accounts a
    where a.household_id = ${householdId} and a.deleted_at is null`);
  return new Map(res.rows.map((r) => [r.id, Number(r.balance)]));
}
