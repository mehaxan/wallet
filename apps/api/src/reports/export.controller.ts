import { Controller, Get, Res } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import type { Response } from 'express';
import { strToU8, zipSync } from 'fflate';
import { Auth, OwnerOnly, type HouseholdAuth } from '../common/http';
import { DbService, type Db } from '../db/db.service';
import * as s from '../db/schema';
import { VERSION_INFO } from '../version.generated';

const README = `Wallet full export
==================

One JSON file and one CSV file per table, for this household only.
Soft-deleted rows are included (deleted_at is set) so nothing is lost.

- Amounts are in poisha: 1 taka = 100 poisha. 125000 means 1,250 taka.
- Dates (local_date, opening_date, from_month) are Asia/Dhaka calendar dates.
- Instants (created_at, occurred_at, ...) are UTC ISO 8601.
- transactions.fields holds the category field values as JSON; field_schemas
  describes them per category and version.
- change_log has every change: entity, field, old and new value, who, when.
- users.json has names and emails only (no passwords or authenticator secrets).

To load this into a fresh database, see docs/runbooks/restore.md
("Import a full export").
`;

function toCsv(rows: Record<string, unknown>[]): string {
  if (!rows.length) return '';
  const cols = Object.keys(rows[0]);
  const cell = (v: unknown) => {
    if (v === null || v === undefined) return '';
    const t = typeof v === 'object' ? JSON.stringify(v) : String(v);
    return /[",\n\r]/.test(t) || /^[=+\-@]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
  };
  return '\uFEFF' + [cols.join(','), ...rows.map((r) => cols.map((c) => cell(r[c])).join(','))].join('\r\n') + '\r\n';
}

/** Every household table, for export and backups-by-hand. */
export async function exportTables(db: Db, householdId: string): Promise<Record<string, Record<string, unknown>[]>> {
  const hh = householdId;
  const members = await db.select().from(s.memberships).where(eq(s.memberships.householdId, hh));
  const userRows = [];
  for (const m of members) {
    const [u] = await db.select({ id: s.users.id, name: s.users.name, email: s.users.email, createdAt: s.users.createdAt }).from(s.users).where(eq(s.users.id, m.userId));
    if (u) userRows.push(u);
  }
  return {
    households: await db.select().from(s.households).where(eq(s.households.id, hh)),
    users: userRows,
    memberships: members,
    accounts: await db.select().from(s.accounts).where(eq(s.accounts.householdId, hh)),
    categories: await db.select().from(s.categories).where(eq(s.categories.householdId, hh)),
    field_schemas: await db.select().from(s.fieldSchemas).where(eq(s.fieldSchemas.householdId, hh)),
    items: await db.select().from(s.items).where(eq(s.items.householdId, hh)),
    transactions: await db.select().from(s.transactions).where(eq(s.transactions.householdId, hh)),
    templates: await db.select().from(s.templates).where(eq(s.templates.householdId, hh)),
    budgets: await db.select().from(s.budgets).where(eq(s.budgets.householdId, hh)),
    weekly_reviews: await db.select().from(s.weeklyReviews).where(eq(s.weeklyReviews.householdId, hh)),
    change_log: await db.select().from(s.changeLog).where(eq(s.changeLog.householdId, hh)),
  };
}

@Controller('export')
export class ExportController {
  constructor(private readonly dbs: DbService) {}

  /** Full data export at any time (FR-RPT-3). Owner only. */
  @OwnerOnly()
  @Get()
  async export(@Auth() a: HouseholdAuth, @Res() res: Response) {
    const tables = await exportTables(this.dbs.db, a.householdId);
    const files: Record<string, Uint8Array> = { 'README.txt': strToU8(README), 'manifest.json': strToU8(JSON.stringify({ format: 1, app: VERSION_INFO, exportedAt: new Date().toISOString() }, null, 2)) };
    for (const [name, rows] of Object.entries(tables)) {
      files[`json/${name}.json`] = strToU8(JSON.stringify(rows, null, 1));
      files[`csv/${name}.csv`] = strToU8(toCsv(rows));
    }
    await this.dbs.write({ householdId: a.householdId, userId: a.userId }, async (tx) => {
      await tx.insert(s.changeLog).values({ householdId: a.householdId, entity: 'household', entityId: a.householdId, action: 'export', userId: a.userId });
    });
    const zip = zipSync(files, { level: 6 });
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="wallet-export-${new Date().toISOString().slice(0, 10)}.zip"`);
    res.send(Buffer.from(zip));
  }
}
