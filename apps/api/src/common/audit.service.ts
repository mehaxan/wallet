import { Injectable } from '@nestjs/common';
import { changeLog } from '../db/schema';
import type { Tx, WriteContext } from '../db/db.service';

const SKIP = new Set(['rev', 'updatedAt', 'updatedBy', 'createdAt', 'householdId', 'id']);

function same(a: unknown, b: unknown): boolean {
  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
}

/**
 * The change log: one row per changed field, written in the same database
 * transaction as the change (FR-TXN-4, FR-HHD-3, FR-HHD-5). Powers entry
 * history, the activity log and conflict history.
 */
@Injectable()
export class AuditService {
  async created(tx: Tx, ctx: WriteContext, entity: string, row: { id: string } & Record<string, unknown>): Promise<void> {
    await tx.insert(changeLog).values({
      householdId: ctx.householdId, entity, entityId: row.id, action: 'create', field: null, oldValue: null,
      newValue: strip(row), userId: ctx.userId, requestId: ctx.requestId,
    });
  }

  /** Log every field that differs between before and after. Returns the changed field names. */
  async updated(tx: Tx, ctx: WriteContext, entity: string, before: Record<string, unknown> & { id: string }, after: Record<string, unknown>): Promise<string[]> {
    const changed: string[] = [];
    for (const key of Object.keys(after)) {
      if (SKIP.has(key) || key === 'deletedAt') continue;
      if (!(key in before) || same(before[key], after[key])) continue;
      changed.push(key);
    }
    if (changed.length) {
      await tx.insert(changeLog).values(changed.map((field) => ({
        householdId: ctx.householdId, entity, entityId: before.id, action: 'update', field,
        oldValue: before[field] ?? null, newValue: after[field] ?? null, userId: ctx.userId, requestId: ctx.requestId,
      })));
    }
    return changed;
  }

  async deleted(tx: Tx, ctx: WriteContext, entity: string, id: string): Promise<void> {
    await tx.insert(changeLog).values({ householdId: ctx.householdId, entity, entityId: id, action: 'delete', userId: ctx.userId, requestId: ctx.requestId });
  }

  async restored(tx: Tx, ctx: WriteContext, entity: string, id: string): Promise<void> {
    await tx.insert(changeLog).values({ householdId: ctx.householdId, entity, entityId: id, action: 'restore', userId: ctx.userId, requestId: ctx.requestId });
  }

  async note(tx: Tx, ctx: WriteContext, entity: string, id: string, action: string, newValue: unknown): Promise<void> {
    await tx.insert(changeLog).values({ householdId: ctx.householdId, entity, entityId: id, action, newValue: newValue as object, userId: ctx.userId, requestId: ctx.requestId });
  }
}

function strip(row: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) if (!SKIP.has(k)) out[k] = v;
  return out;
}
