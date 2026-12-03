import { sql } from 'drizzle-orm';
import type { PgTable } from 'drizzle-orm/pg-core';
import { strFromU8, unzipSync } from 'fflate';
import { hashPassword, newToken } from '../common/crypto';
import type { DbService } from './db.service';
import * as s from './schema';

/**
 * Load a full export (FR-RPT-3) into an empty database. Passwords and
 * authenticators are not in exports, so every user gets an unusable password;
 * run `reset-owner` afterwards and reset the Member from Settings.
 */
export async function importExport(dbs: DbService, zip: Uint8Array): Promise<{ householdId: string; rows: number }> {
  const files = unzipSync(zip);
  const read = <T = Record<string, unknown>>(name: string): T[] => {
    const f = files[`json/${name}.json`];
    return f ? (JSON.parse(strFromU8(f)) as T[]) : [];
  };
  const existing = await dbs.db.select({ n: sql<number>`count(*)::int` }).from(s.households);
  if (existing[0].n > 0) throw new Error('The database already has a household. Import only into an empty database.');
  const households = read<typeof s.households.$inferSelect>('households');
  if (households.length !== 1) throw new Error('The export must hold exactly one household');
  const unusable = await hashPassword(newToken());
  let rows = 0;
  await dbs.db.transaction(async (tx) => {
    const put = async (table: PgTable, data: Record<string, unknown>[]) => {
      for (let i = 0; i < data.length; i += 500) {
        if (data.slice(i, i + 500).length) await tx.insert(table).values(data.slice(i, i + 500) as never);
      }
      rows += data.length;
    };
    await put(s.households, households);
    await put(s.users, read<Record<string, unknown>>('users').map((u) => ({ ...u, passwordHash: unusable })));
    await put(s.memberships, read('memberships'));
    await put(s.accounts, read('accounts'));
    // Categories reference their parent: insert groups first.
    const cats = read<{ parentId: string | null }>('categories');
    await put(s.categories, cats.filter((c) => !c.parentId) as never);
    await put(s.categories, cats.filter((c) => c.parentId) as never);
    await put(s.fieldSchemas, read('field_schemas'));
    await put(s.items, read('items'));
    await put(s.transactions, read('transactions'));
    await put(s.templates, read('templates'));
    await put(s.budgets, read('budgets'));
    await put(s.weeklyReviews, read('weekly_reviews'));
    await put(s.changeLog, read('change_log'));
    await tx.execute(sql`select setval('wallet_rev', greatest((select coalesce(max(rev), 1) from transactions), (select coalesce(max(rev), 1) from categories), (select coalesce(max(rev), 1) from accounts), 1))`);
    await tx.execute(sql`select setval(pg_get_serial_sequence('change_log', 'id'), (select coalesce(max(id), 1) from change_log))`);
  });
  return { householdId: households[0].id, rows };
}
