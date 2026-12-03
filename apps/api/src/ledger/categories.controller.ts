import { Body, Controller, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put } from '@nestjs/common';
import { and, eq, isNull, max } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { FIELD_TYPES, TOTAL_RULES, validateSchema } from '@wallet/shared';
import { AuditService } from '../common/audit.service';
import { Auth, badRequest, conflict, OwnerOnly, parse, RequestId, type HouseholdAuth } from '../common/http';
import { createIdempotent, ctxOf, mustFind, patchRow } from '../common/repo';
import { DbService } from '../db/db.service';
import { budgets, categories, fieldSchemas, items, templates, transactions } from '../db/schema';

type Category = typeof categories.$inferSelect;
type Item = typeof items.$inferSelect;
const uuid = z.string().uuid();
const name = z.string().trim().min(1).max(40);

const fieldDef = z.object({
  key: z.string().regex(/^[a-z][a-z0-9_]{0,31}$/),
  label: z.string().trim().min(1).max(40),
  type: z.enum(FIELD_TYPES),
  required: z.boolean().optional(),
  default: z.union([z.string().max(100), z.number(), z.null()]).optional(),
  options: z.array(z.string().trim().min(1).max(30)).max(30).optional(),
  unit: z.string().max(10).optional(),
});
const totalRule = z.object({
  kind: z.enum(TOTAL_RULES),
  quantity: z.string().optional(), unitPrice: z.string().optional(), fare: z.string().optional(), people: z.string().optional(),
});

@Controller('categories')
export class CategoriesController {
  constructor(private readonly dbs: DbService, private readonly audit: AuditService) {}

  @Post()
  @HttpCode(200)
  async create(@Auth() a: HouseholdAuth, @RequestId() rid: string, @Body() body: unknown) {
    const b = parse(z.object({ id: uuid, name, kind: z.enum(['expense', 'income']), icon: z.string().max(30).default('tag'), parentId: uuid.nullable().optional(), sortOrder: z.number().int().default(1000) }), body);
    const ctx = ctxOf(a, rid);
    return this.dbs.write(ctx, async (tx) => {
      if (b.parentId) {
        const parent = await mustFind<Category>(tx, categories, a.householdId, b.parentId, 'Group');
        if (parent.parentId) throw badRequest('Categories have two levels only');
        if (parent.kind !== b.kind) throw badRequest('A category must match its group');
      }
      return (await createIdempotent(tx, ctx, this.audit, 'category', categories, { ...b, parentId: b.parentId ?? null })).row;
    });
  }

  @Patch(':id')
  async update(@Auth() a: HouseholdAuth, @RequestId() rid: string, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    const b = parse(z.object({ name: name.optional(), icon: z.string().max(30).optional(), parentId: uuid.nullable().optional(), sortOrder: z.number().int().optional(), archived: z.boolean().optional() }), body);
    const ctx = ctxOf(a, rid);
    return this.dbs.write(ctx, async (tx) => {
      const before = await mustFind<Category>(tx, categories, a.householdId, id, 'Category');
      if (before.system && b.archived) throw badRequest(`${before.name} is used by the app and cannot be archived`);
      if (b.parentId) {
        if (b.parentId === id) throw badRequest('A category cannot be its own group');
        const parent = await mustFind<Category>(tx, categories, a.householdId, b.parentId, 'Group');
        if (parent.parentId) throw badRequest('Categories have two levels only');
        const kids = await tx.select({ id: categories.id }).from(categories).where(and(eq(categories.parentId, id), isNull(categories.deletedAt))).limit(1);
        if (kids.length) throw badRequest('A group with categories cannot move into another group');
      }
      return patchRow(tx, ctx, this.audit, 'category', categories, before, b);
    });
  }

  /** Reorder within the household in one call (drag and drop). */
  @Post('reorder')
  @HttpCode(200)
  async reorder(@Auth() a: HouseholdAuth, @RequestId() rid: string, @Body() body: unknown) {
    const b = parse(z.object({ ids: z.array(uuid).min(1).max(500) }), body);
    const ctx = ctxOf(a, rid);
    await this.dbs.write(ctx, async (tx) => {
      for (const [i, id] of b.ids.entries()) {
        const before = await mustFind<Category>(tx, categories, a.householdId, id, 'Category');
        await patchRow(tx, ctx, this.audit, 'category', categories, before, { sortOrder: i });
      }
    });
    return { ok: true };
  }

  /**
   * Merge a category into another (FR-CAT-2): entries, budgets, items and
   * templates move to the kept category, and the merged one is archived.
   */
  @Post(':id/merge')
  @HttpCode(200)
  async merge(@Auth() a: HouseholdAuth, @RequestId() rid: string, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    const b = parse(z.object({ intoId: uuid }), body);
    if (b.intoId === id) throw badRequest('Pick a different category');
    const ctx = ctxOf(a, rid);
    return this.dbs.write(ctx, async (tx) => {
      const from = await mustFind<Category>(tx, categories, a.householdId, id, 'Category');
      const into = await mustFind<Category>(tx, categories, a.householdId, b.intoId, 'Category');
      if (from.system) throw badRequest(`${from.name} is used by the app and cannot be merged`);
      if (from.kind !== into.kind) throw badRequest('Both categories must be expense or both income');
      const kids = await tx.select({ id: categories.id }).from(categories).where(and(eq(categories.parentId, id), isNull(categories.deletedAt))).limit(1);
      if (kids.length) throw badRequest('Move or merge the categories in this group first');

      const moved = await tx.select().from(transactions).where(and(eq(transactions.householdId, a.householdId), eq(transactions.categoryId, id)));
      for (const t of moved) {
        // Field values belong to the old category's schema: keep them in history but clear them on the entry.
        await patchRow(tx, ctx, this.audit, 'transaction', transactions, t, { categoryId: into.id, fields: {}, fieldVersion: into.fieldVersion, itemId: null });
      }
      // Items move across unless the kept category already has one with the same name.
      const fromItems = await tx.select().from(items).where(and(eq(items.categoryId, id), isNull(items.deletedAt)));
      const intoItems = await tx.select().from(items).where(and(eq(items.categoryId, into.id), isNull(items.deletedAt)));
      for (const it of fromItems) {
        const twin = intoItems.find((x) => x.name.toLowerCase() === it.name.toLowerCase());
        if (twin) await patchRow<Item>(tx, ctx, this.audit, 'item', items, it, { archived: true, deletedAt: new Date().toISOString() });
        else await patchRow<Item>(tx, ctx, this.audit, 'item', items, it, { categoryId: into.id });
      }
      const fromBudgets = await tx.select().from(budgets).where(and(eq(budgets.categoryId, id), isNull(budgets.deletedAt)));
      for (const bu of fromBudgets) {
        const clash = await tx.select().from(budgets).where(and(eq(budgets.categoryId, into.id), eq(budgets.fromMonth, bu.fromMonth), isNull(budgets.deletedAt))).limit(1);
        if (clash[0]) {
          await patchRow(tx, ctx, this.audit, 'budget', budgets, clash[0], { limit: clash[0].limit + bu.limit });
          await patchRow(tx, ctx, this.audit, 'budget', budgets, bu, { deletedAt: new Date().toISOString() });
        } else {
          await patchRow(tx, ctx, this.audit, 'budget', budgets, bu, { categoryId: into.id });
        }
      }
      const tpls = await tx.select().from(templates).where(and(eq(templates.householdId, a.householdId), isNull(templates.deletedAt)));
      for (const t of tpls) {
        if (!t.entries.some((e) => e.categoryId === id)) continue;
        await patchRow(tx, ctx, this.audit, 'template', templates, t, { entries: t.entries.map((e) => (e.categoryId === id ? { ...e, categoryId: into.id, itemId: null, fields: {} } : e)) });
      }
      const merged = await patchRow(tx, ctx, this.audit, 'category', categories, from, { archived: true });
      await this.audit.note(tx, ctx, 'category', from.id, 'merge', { intoId: into.id, entries: moved.length });
      return { category: merged, movedEntries: moved.length };
    });
  }

  /** Change a category's fields and total rule: creates a new version; old entries keep theirs (FR-ITM-9). */
  @OwnerOnly()
  @Put(':id/fields')
  async setFields(@Auth() a: HouseholdAuth, @RequestId() rid: string, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    const b = parse(z.object({ fields: z.array(fieldDef).max(12), totalRule }), body);
    const errs = validateSchema(b);
    if (errs.length) throw badRequest(errs.join('. '));
    const ctx = ctxOf(a, rid);
    return this.dbs.write(ctx, async (tx) => {
      const cat = await mustFind<Category>(tx, categories, a.householdId, id, 'Category');
      const cur = await tx.select({ v: max(fieldSchemas.version) }).from(fieldSchemas).where(eq(fieldSchemas.categoryId, id));
      const version = (cur[0]?.v ?? 0) + 1;
      const { row } = await createIdempotent(tx, ctx, this.audit, 'field_schema', fieldSchemas, { id: randomUUID(), categoryId: id, version, fields: b.fields, totalRule: b.totalRule });
      const category = await patchRow(tx, ctx, this.audit, 'category', categories, cat, { fieldVersion: version });
      return { schema: row, category };
    });
  }
}

@Controller('items')
export class ItemsController {
  constructor(private readonly dbs: DbService, private readonly audit: AuditService) {}

  /** Create an item on the spot from Add entry (FR-ITM-8). */
  @Post()
  @HttpCode(200)
  async create(@Auth() a: HouseholdAuth, @RequestId() rid: string, @Body() body: unknown) {
    const b = parse(z.object({ id: uuid, categoryId: uuid, name, unit: z.string().max(10).nullable().optional() }), body);
    const ctx = ctxOf(a, rid);
    return this.dbs.write(ctx, async (tx) => {
      await mustFind<Category>(tx, categories, a.householdId, b.categoryId, 'Category');
      const dupe = await tx.select().from(items).where(and(eq(items.householdId, a.householdId), eq(items.categoryId, b.categoryId), isNull(items.deletedAt))).then((r) => r.find((x) => x.name.toLowerCase() === b.name.toLowerCase() && x.id !== b.id));
      if (dupe) {
        // One name per item: return the existing one instead of a duplicate.
        if (dupe.archived) return patchRow<Item>(tx, ctx, this.audit, 'item', items, dupe, { archived: false });
        return dupe;
      }
      return (await createIdempotent(tx, ctx, this.audit, 'item', items, { ...b, unit: b.unit ?? null })).row;
    });
  }

  @Patch(':id')
  async update(@Auth() a: HouseholdAuth, @RequestId() rid: string, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    const b = parse(z.object({ name: name.optional(), unit: z.string().max(10).nullable().optional(), archived: z.boolean().optional() }), body);
    const ctx = ctxOf(a, rid);
    return this.dbs.write(ctx, async (tx) => {
      const before = await mustFind<Item>(tx, items, a.householdId, id, 'Item');
      if (b.name && b.name.toLowerCase() !== before.name.toLowerCase()) {
        const dupe = await tx.select().from(items).where(and(eq(items.categoryId, before.categoryId), isNull(items.deletedAt))).then((r) => r.find((x) => x.name.toLowerCase() === b.name!.toLowerCase()));
        if (dupe) throw conflict(`${dupe.name} already exists in this category`);
      }
      return patchRow(tx, ctx, this.audit, 'item', items, before, b);
    });
  }
}
