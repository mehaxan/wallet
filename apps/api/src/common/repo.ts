import { and, eq, isNull, type SQL } from 'drizzle-orm';
import type { PgColumn, PgTable } from 'drizzle-orm/pg-core';
import type { Tx, WriteContext } from '../db/db.service';
import { AuditService } from './audit.service';
import { conflict, notFound } from './http';

/** A synced household table: has id, householdId and deletedAt columns. */
export type SyncedTable = PgTable & { id: PgColumn; householdId: PgColumn; deletedAt: PgColumn };
type Row = Record<string, unknown> & { id: string; householdId: string; deletedAt: string | null };

/**
 * The tenancy rule in one place (NFR-SEC-2): every read and write is scoped
 * by household id taken from the session, never from the request body.
 */
export function scoped(table: SyncedTable, householdId: string, ...extra: (SQL | undefined)[]): SQL {
  return and(eq(table.householdId, householdId), ...extra) as SQL;
}

export async function findOne<T extends Row>(tx: Tx, table: SyncedTable, householdId: string, id: string, opts: { includeDeleted?: boolean } = {}): Promise<T | null> {
  const where = opts.includeDeleted ? scoped(table, householdId, eq(table.id, id)) : scoped(table, householdId, eq(table.id, id), isNull(table.deletedAt));
  const rows = (await tx.select().from(table as PgTable).where(where).limit(1)) as unknown as T[];
  return rows[0] ?? null;
}

export async function mustFind<T extends Row>(tx: Tx, table: SyncedTable, householdId: string, id: string, what: string): Promise<T> {
  const r = await findOne<T>(tx, table, householdId, id);
  if (!r) throw notFound(`${what} not found`);
  return r;
}

/**
 * Insert with a client-generated id. Sending the same id again returns the
 * stored row unchanged (offline replays, NFR-OFL-1). An id that exists in
 * another household is refused.
 */
export async function createIdempotent<T extends Row>(
  tx: Tx, ctx: WriteContext, audit: AuditService, entity: string, table: SyncedTable, values: Record<string, unknown> & { id: string },
): Promise<{ row: T; created: boolean }> {
  const existing = (await tx.select().from(table as PgTable).where(eq(table.id, values.id)).limit(1)) as unknown as T[];
  if (existing[0]) {
    if (existing[0].householdId !== ctx.householdId) throw conflict('That id is already used');
    return { row: existing[0], created: false };
  }
  const rows = (await tx.insert(table).values({ ...values, householdId: ctx.householdId, updatedBy: ctx.userId } as never).returning()) as unknown as T[];
  await audit.created(tx, ctx, entity, rows[0]);
  return { row: rows[0], created: true };
}

/** Update only the given fields (last write per field wins, FR-HHD-5) and log each change. */
export async function patchRow<T extends Row>(
  tx: Tx, ctx: WriteContext, audit: AuditService, entity: string, table: SyncedTable, before: T, patch: Record<string, unknown>,
): Promise<T> {
  const changes: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined) continue;
    if (JSON.stringify(before[k] ?? null) !== JSON.stringify(v ?? null)) changes[k] = v;
  }
  if (!Object.keys(changes).length) return before;
  const rows = (await tx.update(table).set({ ...changes, updatedBy: ctx.userId } as never).where(scoped(table, ctx.householdId, eq(table.id, before.id))).returning()) as unknown as T[];
  await audit.updated(tx, ctx, entity, before, changes);
  return rows[0];
}

export async function softDelete(tx: Tx, ctx: WriteContext, audit: AuditService, entity: string, table: SyncedTable, id: string): Promise<boolean> {
  const rows = await tx.update(table).set({ deletedAt: new Date().toISOString(), updatedBy: ctx.userId } as never)
    .where(scoped(table, ctx.householdId, eq(table.id, id), isNull(table.deletedAt))).returning({ id: table.id });
  if (rows.length) await audit.deleted(tx, ctx, entity, id);
  return rows.length > 0;
}

export async function restoreRow(tx: Tx, ctx: WriteContext, audit: AuditService, entity: string, table: SyncedTable, id: string): Promise<boolean> {
  const rows = await tx.update(table).set({ deletedAt: null, updatedBy: ctx.userId } as never)
    .where(scoped(table, ctx.householdId, eq(table.id, id))).returning({ id: table.id });
  if (rows.length) await audit.restored(tx, ctx, entity, id);
  return rows.length > 0;
}

export function ctxOf(a: { householdId: string; userId: string }, requestId?: string): WriteContext {
  return { householdId: a.householdId, userId: a.userId, requestId };
}
