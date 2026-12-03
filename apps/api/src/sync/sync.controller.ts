import { Controller, Get, MessageEvent, Query, Req, Sse } from '@nestjs/common';
import { and, desc, eq, gt, gte, isNull, lt, or, sql } from 'drizzle-orm';
import { Observable } from 'rxjs';
import { addDays, todayLocal, type ChangeLogEntry, type SyncChanges } from '@wallet/shared';
import { Auth, badRequest, type AuthedRequest, type HouseholdAuth } from '../common/http';
import { EventsService } from '../common/events.service';
import type { PgColumn } from 'drizzle-orm/pg-core';
import type { SyncedTable } from '../common/repo';
import { DbService, type Tx } from '../db/db.service';
import { accounts, budgets, categories, changeLog, fieldSchemas, households, items, templates, transactions, users } from '../db/schema';
import { listMembers } from '../household/household.controller';
import { accountBalances } from '../ledger/balances';

/** Days of entries a device keeps for offline viewing (NFR-OFL-2). */
export const OFFLINE_DAYS = 90;

@Controller()
export class SyncController {
  constructor(private readonly dbs: DbService, private readonly events: EventsService) {}

  /**
   * Everything that changed since a cursor (FR-HHD-2). With since=0 this is
   * a full snapshot: all settings and the last 90 days of entries. Deltas
   * include soft-deleted rows so devices drop them.
   */
  @Get('sync/changes')
  async changes(@Auth() a: HouseholdAuth, @Query('since') sinceRaw?: string): Promise<SyncChanges & { balances: Record<string, number> }> {
    const since = Number(sinceRaw ?? 0);
    if (!Number.isSafeInteger(since) || since < 0) throw badRequest('Bad cursor');
    const hh = a.householdId;
    return this.dbs.db.transaction(async (tx: Tx) => {
      // Wait for in-flight writes of this household so the cursor never skips a row.
      await tx.execute(sql`select pg_advisory_xact_lock_shared(hashtextextended(${hh}, 0))`);
      const full = since === 0;
      const delta = (t: SyncedTable & { rev: PgColumn }) =>
        full ? and(eq(t.householdId, hh), isNull(t.deletedAt)) : and(eq(t.householdId, hh), gt(t.rev, since));
      const [household] = await tx.select().from(households).where(full ? eq(households.id, hh) : and(eq(households.id, hh), gt(households.rev, since)));
      // Sequential: one transaction client runs one query at a time.
      const acc = await tx.select().from(accounts).where(delta(accounts));
      const cats = await tx.select().from(categories).where(delta(categories));
      const schemas = await tx.select().from(fieldSchemas).where(delta(fieldSchemas));
      const its = await tx.select().from(items).where(delta(items));
      const tpls = await tx.select().from(templates).where(delta(templates));
      const buds = await tx.select().from(budgets).where(delta(budgets));
      const windowStart = addDays(todayLocal(), -OFFLINE_DAYS);
      const txns = await tx.select().from(transactions).where(full
        ? and(eq(transactions.householdId, hh), isNull(transactions.deletedAt), gte(transactions.localDate, windowStart))
        : and(eq(transactions.householdId, hh), gt(transactions.rev, since)));
      const revs = [since, household?.rev ?? 0, ...[acc, cats, schemas, its, tpls, buds, txns].flatMap((rows) => rows.map((r) => r.rev))];
      let rev = Math.max(...revs);
      if (full) {
        // A full snapshot only returns recent entries, so take the cursor from all of them.
        const r = await tx.execute<{ rev: number | null }>(sql`select max(rev)::bigint as rev from transactions where household_id = ${hh}`);
        rev = Math.max(rev, Number(r.rows[0]?.rev ?? 0));
      }
      const balances = Object.fromEntries(await accountBalances(tx, hh));
      return {
        rev, full, household: household ?? null, members: await listMembers(tx, hh),
        accounts: acc, categories: cats, fieldSchemas: schemas, items: its, transactions: txns,
        templates: tpls, budgets: buds, balances,
      } as unknown as SyncChanges & { balances: Record<string, number> };
    });
  }

  /** Server-sent events: "changed" after every committed write in the household. */
  @Sse('sync/events')
  stream(@Auth() a: HouseholdAuth, @Req() req: AuthedRequest): Observable<MessageEvent> {
    return new Observable<MessageEvent>((sub) => {
      sub.next({ type: 'hello', data: { connected: true } });
      const off = this.events.subscribe(a.householdId, a.sessionId, (e) => {
        sub.next({ type: e.type, data: {} });
        if (e.type === 'signed-out') sub.complete();
      });
      // Heartbeat keeps proxies from closing an idle stream.
      const beat = setInterval(() => sub.next({ type: 'ping', data: {} }), 25_000);
      const close = () => {
        clearInterval(beat);
        off();
      };
      req.on('close', close);
      return close;
    });
  }

  /** History of one record (FR-TXN-4). */
  @Get('history/:entityId')
  async history(@Auth() a: HouseholdAuth, @Req() req: AuthedRequest): Promise<ChangeLogEntry[]> {
    const entityId = req.params['entityId'];
    const rows = await this.dbs.db.select({ c: changeLog, name: users.name }).from(changeLog).leftJoin(users, eq(users.id, changeLog.userId))
      .where(and(eq(changeLog.householdId, a.householdId), eq(changeLog.entityId, String(entityId)))).orderBy(desc(changeLog.id)).limit(200);
    return rows.map((r) => toEntry(r.c, r.name));
  }

  /** The household activity log (FR-HHD-3): newest first, filterable by person and entity. */
  @Get('activity-log')
  async activity(@Auth() a: HouseholdAuth, @Query('userId') userId?: string, @Query('entity') entity?: string, @Query('before') before?: string): Promise<ChangeLogEntry[]> {
    const conds = [eq(changeLog.householdId, a.householdId)];
    if (userId) conds.push(eq(changeLog.userId, userId));
    if (entity) conds.push(eq(changeLog.entity, entity));
    if (before && /^\d+$/.test(before)) conds.push(lt(changeLog.id, Number(before)));
    // Field-level updates of rev-only bookkeeping (sort order) are noise in the log.
    conds.push(or(isNull(changeLog.field), sql`${changeLog.field} <> 'sortOrder'`)!);
    const rows = await this.dbs.db.select({ c: changeLog, name: users.name }).from(changeLog).leftJoin(users, eq(users.id, changeLog.userId))
      .where(and(...conds)).orderBy(desc(changeLog.id)).limit(100);
    return rows.map((r) => toEntry(r.c, r.name));
  }
}

function toEntry(c: typeof changeLog.$inferSelect, name: string | null): ChangeLogEntry {
  return {
    id: c.id, entity: c.entity, entityId: c.entityId, action: c.action as ChangeLogEntry['action'], field: c.field,
    oldValue: c.oldValue, newValue: c.newValue, userId: c.userId, userName: name, at: c.at,
  };
}
