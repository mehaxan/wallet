import { Injectable } from '@nestjs/common';
import { and, desc, eq, gte, ilike, inArray, isNull, lt, or, sql, type SQL } from 'drizzle-orm';
import {
  computeTotal, EMPTY_SCHEMA, instantFor, validateFieldValues, WHY_OPTIONS, type FieldSchema, type FieldValues,
  type SystemCategory, type TxnType,
} from '@wallet/shared';
import { AuditService } from '../common/audit.service';
import { ApiError, badRequest, notFound } from '../common/http';
import { createIdempotent, findOne, patchRow, restoreRow, softDelete } from '../common/repo';
import type { DbOrTx, Tx, WriteContext } from '../db/db.service';
import { accounts, categories, fieldSchemas, items, transactions } from '../db/schema';

type TxnRow = typeof transactions.$inferSelect;
type Category = typeof categories.$inferSelect;

export interface LineInput {
  id: string;
  type: TxnType;
  amount: number;
  accountId: string;
  toAccountId?: string | null;
  categoryId?: string | null;
  itemId?: string | null;
  fields?: FieldValues;
  fieldVersion?: number;
  why?: string | null;
  forWhom?: string | null;
  occasion?: string | null;
  note?: string | null;
  tags?: string[];
  splitGroupId?: string | null;
  templateId?: string | null;
  feeForId?: string | null;
  /** Transfers: an optional fee saved as a linked expense in Fees (D34). */
  fee?: { id: string; amount: number } | null;
}

export interface BatchInput {
  occurredAt?: string;
  localDate: string;
  cartId: string | null;
  lines: LineInput[];
}

export interface SearchQuery {
  from?: string;
  to?: string;
  q?: string;
  categoryIds?: string[];
  accountIds?: string[];
  itemIds?: string[];
  userIds?: string[];
  types?: TxnType[];
  why?: string[];
  tags?: string[];
  minAmount?: number;
  maxAmount?: number;
  includeDeleted?: boolean;
  limit?: number;
  before?: string;
}

function lineError(index: number, message: string): ApiError {
  return new ApiError(400, 'validation', message, [{ path: `lines.${index}`, message }]);
}

@Injectable()
export class TransactionsService {
  constructor(private readonly audit: AuditService) {}

  async systemCategory(tx: DbOrTx, householdId: string, system: SystemCategory): Promise<Category | null> {
    const rows = await tx.select().from(categories).where(and(eq(categories.householdId, householdId), eq(categories.system, system), isNull(categories.deletedAt))).limit(1);
    return rows[0] ?? null;
  }

  async schemaFor(tx: DbOrTx, householdId: string, categoryId: string, version: number): Promise<FieldSchema | null> {
    if (version === 0) return EMPTY_SCHEMA;
    const rows = await tx.select().from(fieldSchemas)
      .where(and(eq(fieldSchemas.householdId, householdId), eq(fieldSchemas.categoryId, categoryId), eq(fieldSchemas.version, version))).limit(1);
    const r = rows[0];
    return r ? { version: r.version, fields: r.fields, totalRule: r.totalRule } : null;
  }

  /** Check one line against accounts, category kind, item and category fields. */
  private async validate(tx: Tx, householdId: string, line: LineInput, i: number, opts: { allowArchived?: boolean } = {}): Promise<{ fieldVersion: number }> {
    if (!Number.isSafeInteger(line.amount) || line.amount <= 0) throw lineError(i, 'Amount must be more than zero');
    const acct = await findOne<typeof accounts.$inferSelect>(tx, accounts, householdId, line.accountId);
    if (!acct || (acct.archived && !opts.allowArchived)) throw lineError(i, 'Pick an account');
    if (line.why && !(WHY_OPTIONS as readonly string[]).includes(line.why)) throw lineError(i, 'Unknown reason');

    if (line.type === 'transfer') {
      if (!line.toAccountId || line.toAccountId === line.accountId) throw lineError(i, 'Pick a different account to move money to');
      const to = await findOne<typeof accounts.$inferSelect>(tx, accounts, householdId, line.toAccountId);
      if (!to || (to.archived && !opts.allowArchived)) throw lineError(i, 'Pick an account to move money to');
      if (line.categoryId || line.itemId || (line.fields && Object.keys(line.fields).length)) throw lineError(i, 'Transfers have no category');
      return { fieldVersion: 0 };
    }
    if (line.toAccountId) throw lineError(i, 'Only transfers have a second account');
    if (!line.categoryId) throw lineError(i, 'Pick a category');
    const cat = await findOne<Category>(tx, categories, householdId, line.categoryId);
    if (!cat || (cat.archived && !opts.allowArchived)) throw lineError(i, 'Pick a category');
    if (cat.kind !== line.type && cat.system !== 'untracked') throw lineError(i, `${cat.name} is not an ${line.type} category`);
    if (line.itemId) {
      const item = await findOne<typeof items.$inferSelect>(tx, items, householdId, line.itemId);
      if (!item || item.categoryId !== cat.id) throw lineError(i, 'That item belongs to another category');
    }
    // Validate against the schema version the client saw: entries made
    // offline before a field change stay valid (FR-ITM-9).
    const version = line.fieldVersion ?? cat.fieldVersion;
    const schema = await this.schemaFor(tx, householdId, cat.id, version);
    if (!schema) throw lineError(i, 'Unknown field version');
    const values = line.fields ?? {};
    const errs = validateFieldValues(schema, values);
    if (errs.length) throw new ApiError(400, 'validation', 'Some fields are not valid', errs.map((e) => ({ path: `lines.${i}.fields.${e.key}`, message: e.message })));
    const total = computeTotal(schema, values);
    if (total !== null && total !== line.amount) throw lineError(i, 'The amount does not match the fields');
    return { fieldVersion: version };
  }

  /** Save a cart (FR-TXN-8): each line becomes its own entry, all or nothing. */
  async createLines(tx: Tx, ctx: WriteContext, batch: BatchInput): Promise<TxnRow[]> {
    if (!batch.lines.length) throw badRequest('Add at least one line');
    const occurredAt = batch.occurredAt ?? instantFor(batch.localDate).toISOString();
    const out: TxnRow[] = [];
    let fees: Category | null | undefined;
    for (const [i, line] of batch.lines.entries()) {
      const existing = await tx.select().from(transactions).where(eq(transactions.id, line.id)).limit(1);
      if (existing[0]) {
        // Replay of an entry already saved (offline queue): return it unchanged.
        if (existing[0].householdId !== ctx.householdId) throw lineError(i, 'That id is already used');
        out.push(existing[0]);
        continue;
      }
      const { fieldVersion } = await this.validate(tx, ctx.householdId, line, i);
      const values = {
        id: line.id, type: line.type, amount: line.amount, occurredAt, localDate: batch.localDate,
        accountId: line.accountId, toAccountId: line.type === 'transfer' ? line.toAccountId ?? null : null,
        categoryId: line.type === 'transfer' ? null : line.categoryId ?? null, itemId: line.itemId ?? null,
        fields: line.fields ?? {}, fieldVersion, why: line.why ?? null, forWhom: line.forWhom?.trim() || null,
        occasion: line.occasion?.trim() || null, note: line.note?.trim() || null, tags: (line.tags ?? []).map((t) => t.trim()).filter(Boolean),
        cartId: batch.cartId, splitGroupId: line.splitGroupId ?? null, feeForId: line.feeForId ?? null,
        templateId: line.templateId ?? null, createdBy: ctx.userId!,
      };
      const { row } = await createIdempotent<TxnRow>(tx, ctx, this.audit, 'transaction', transactions, values);
      out.push(row);
      if (line.type === 'transfer' && line.fee && line.fee.amount > 0) {
        fees ??= await this.systemCategory(tx, ctx.householdId, 'fees');
        if (!fees) throw lineError(i, 'The Fees category is missing');
        const fee = await createIdempotent<TxnRow>(tx, ctx, this.audit, 'transaction', transactions, {
          ...values, id: line.fee.id, type: 'expense', amount: line.fee.amount, toAccountId: null, categoryId: fees.id, itemId: null,
          fields: {}, fieldVersion: 0, note: 'Transfer fee', feeForId: row.id, why: null,
        });
        out.push(fee.row);
      }
    }
    return out;
  }

  async update(tx: Tx, ctx: WriteContext, id: string, patch: Partial<LineInput> & { localDate?: string }): Promise<TxnRow> {
    const before = await findOne<TxnRow>(tx, transactions, ctx.householdId, id);
    if (!before) throw notFound('Entry not found');
    const merged: LineInput = {
      id, type: patch.type ?? before.type, amount: patch.amount ?? before.amount, accountId: patch.accountId ?? before.accountId,
      toAccountId: patch.toAccountId !== undefined ? patch.toAccountId : before.toAccountId,
      categoryId: patch.categoryId !== undefined ? patch.categoryId : before.categoryId,
      itemId: patch.itemId !== undefined ? patch.itemId : before.itemId,
      fields: patch.fields ?? before.fields, fieldVersion: patch.fieldVersion ?? before.fieldVersion,
      why: patch.why !== undefined ? patch.why : before.why,
    };
    if (merged.type === 'transfer') { merged.categoryId = null; merged.itemId = null; merged.fields = {}; merged.fieldVersion = 0; }
    else merged.toAccountId = null;
    // If the category changed but the client did not send fields for it, drop the old category's values.
    if (patch.categoryId !== undefined && patch.categoryId !== before.categoryId && patch.fields === undefined) {
      merged.fields = {};
      merged.itemId = patch.itemId ?? null;
      merged.fieldVersion = undefined;
    }
    const { fieldVersion } = await this.validate(tx, ctx.householdId, merged, 0, { allowArchived: true });
    const changes: Record<string, unknown> = {
      type: merged.type, amount: merged.amount, accountId: merged.accountId, toAccountId: merged.toAccountId,
      categoryId: merged.categoryId, itemId: merged.itemId, fields: merged.fields, fieldVersion, why: merged.why,
    };
    for (const k of ['forWhom', 'occasion', 'note'] as const) if (patch[k] !== undefined) changes[k] = patch[k]?.trim() || null;
    if (patch.tags !== undefined) changes['tags'] = patch.tags.map((t) => t.trim()).filter(Boolean);
    if (patch.splitGroupId !== undefined) changes['splitGroupId'] = patch.splitGroupId;
    if (patch.localDate !== undefined && patch.localDate !== before.localDate) {
      changes['localDate'] = patch.localDate;
      changes['occurredAt'] = instantFor(patch.localDate, new Date(before.occurredAt)).toISOString();
    }
    return patchRow(tx, ctx, this.audit, 'transaction', transactions, before, changes);
  }

  /** Soft delete entries; a transfer takes its fee with it. */
  async remove(tx: Tx, ctx: WriteContext, ids: string[]): Promise<string[]> {
    if (!ids.length) return [];
    // Deleting twice is fine (offline replays); deleting an unknown entry is not.
    const known = await tx.select({ id: transactions.id }).from(transactions).where(and(eq(transactions.householdId, ctx.householdId), inArray(transactions.id, ids)));
    if (known.length < new Set(ids).size) throw notFound('Entry not found');
    const fees = await tx.select({ id: transactions.id }).from(transactions)
      .where(and(eq(transactions.householdId, ctx.householdId), inArray(transactions.feeForId, ids), isNull(transactions.deletedAt)));
    const all = [...new Set([...ids, ...fees.map((f) => f.id)])];
    const done: string[] = [];
    for (const id of all) if (await softDelete(tx, ctx, this.audit, 'transaction', transactions, id)) done.push(id);
    return done;
  }

  async restore(tx: Tx, ctx: WriteContext, id: string): Promise<TxnRow> {
    const row = await findOne<TxnRow>(tx, transactions, ctx.householdId, id, { includeDeleted: true });
    if (!row) throw notFound('Entry not found');
    if (row.deletedAt) {
      await restoreRow(tx, ctx, this.audit, 'transaction', transactions, id);
      const fees = await tx.select({ id: transactions.id }).from(transactions).where(and(eq(transactions.householdId, ctx.householdId), eq(transactions.feeForId, id)));
      for (const f of fees) await restoreRow(tx, ctx, this.audit, 'transaction', transactions, f.id);
    }
    return (await findOne<TxnRow>(tx, transactions, ctx.householdId, id))!;
  }

  /** Replace the parts of a split payment (FR-TXN-7). */
  async replaceSplit(tx: Tx, ctx: WriteContext, groupId: string, batch: BatchInput): Promise<TxnRow[]> {
    const existing = await tx.select().from(transactions)
      .where(and(eq(transactions.householdId, ctx.householdId), eq(transactions.splitGroupId, groupId), isNull(transactions.deletedAt)));
    const keep = new Set(batch.lines.map((l) => l.id));
    await this.remove(tx, ctx, existing.filter((e) => !keep.has(e.id)).map((e) => e.id));
    const out: TxnRow[] = [];
    for (const [i, line] of batch.lines.entries()) {
      if (line.type !== 'expense' && line.type !== 'income') throw lineError(i, 'Split parts are expenses or income');
      const cur = existing.find((e) => e.id === line.id);
      // An entry being split for the first time becomes the first part, keeping its id and history.
      const adopt = cur ? null : await findOne<TxnRow>(tx, transactions, ctx.householdId, line.id);
      if (adopt && adopt.splitGroupId && adopt.splitGroupId !== groupId) throw lineError(i, 'That entry is part of another split');
      if (adopt && adopt.type === 'transfer') throw lineError(i, 'Transfers cannot be split');
      if (cur || adopt) out.push(await this.update(tx, ctx, line.id, { ...line, localDate: batch.localDate, splitGroupId: groupId }));
      else out.push(...(await this.createLines(tx, ctx, { ...batch, lines: [{ ...line, splitGroupId: groupId }] })));
    }
    return out;
  }

  search(db: DbOrTx, householdId: string, q: SearchQuery) {
    const conds: (SQL | undefined)[] = [eq(transactions.householdId, householdId)];
    if (!q.includeDeleted) conds.push(isNull(transactions.deletedAt));
    if (q.from) conds.push(gte(transactions.localDate, q.from));
    if (q.to) conds.push(lt(transactions.localDate, q.to));
    if (q.categoryIds?.length) {
      // A parent category matches its children too.
      conds.push(or(inArray(transactions.categoryId, q.categoryIds),
        inArray(transactions.categoryId, db.select({ id: categories.id }).from(categories).where(and(eq(categories.householdId, householdId), inArray(categories.parentId, q.categoryIds))))));
    }
    if (q.accountIds?.length) conds.push(or(inArray(transactions.accountId, q.accountIds), inArray(transactions.toAccountId, q.accountIds)));
    if (q.itemIds?.length) conds.push(inArray(transactions.itemId, q.itemIds));
    if (q.userIds?.length) conds.push(inArray(transactions.createdBy, q.userIds));
    if (q.types?.length) conds.push(inArray(transactions.type, q.types));
    if (q.why?.length) conds.push(inArray(transactions.why, q.why));
    if (q.tags?.length) conds.push(sql`${transactions.tags} && ${sql.param(q.tags)}::text[]`);
    if (q.minAmount !== undefined) conds.push(gte(transactions.amount, q.minAmount));
    if (q.maxAmount !== undefined) conds.push(sql`${transactions.amount} <= ${q.maxAmount}`);
    if (q.before) conds.push(lt(transactions.occurredAt, q.before));
    if (q.q?.trim()) {
      const like = `%${q.q.trim().replace(/[%_\\]/g, (c) => '\\' + c)}%`;
      conds.push(or(
        ilike(transactions.note, like), ilike(transactions.occasion, like), ilike(transactions.forWhom, like),
        sql`${transactions.fields}::text ilike ${like}`,
        inArray(transactions.itemId, db.select({ id: items.id }).from(items).where(and(eq(items.householdId, householdId), ilike(items.name, like)))),
        inArray(transactions.categoryId, db.select({ id: categories.id }).from(categories).where(and(eq(categories.householdId, householdId), ilike(categories.name, like)))),
        sql`exists (select 1 from unnest(${transactions.tags}) t where t ilike ${like})`,
      ));
    }
    return db.select().from(transactions).where(and(...conds)).orderBy(desc(transactions.localDate), desc(transactions.occurredAt)).limit(Math.min(q.limit ?? 200, 2000));
  }
}
