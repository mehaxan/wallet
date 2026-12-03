import { Body, Controller, Delete, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put } from '@nestjs/common';
import { and, eq, isNull } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { isLocalDate, TXN_TYPES } from '@wallet/shared';
import { AuditService } from '../common/audit.service';
import { Auth, notFound, parse, RequestId, type HouseholdAuth } from '../common/http';
import { createIdempotent, ctxOf, findOne, mustFind, patchRow, softDelete } from '../common/repo';
import { DbService } from '../db/db.service';
import { budgets, categories, templates } from '../db/schema';

type TemplateRow = typeof templates.$inferSelect;
const uuid = z.string().uuid();
const localDate = z.string().refine(isLocalDate, 'Not a date');

const entry = z.object({
  type: z.enum(TXN_TYPES),
  amount: z.number().int().min(0),
  accountId: uuid.nullable().default(null),
  toAccountId: uuid.nullable().default(null),
  categoryId: uuid.nullable().default(null),
  itemId: uuid.nullable().default(null),
  fields: z.record(z.string(), z.union([z.string().max(200), z.number(), z.null()])).default({}),
  note: z.string().max(500).nullable().default(null),
});

export const scheduleSchema = z.object({
  freq: z.enum(['weekly', 'monthly', 'every_n_days']),
  weekday: z.number().int().min(0).max(6).optional(),
  day: z.number().int().min(1).max(31).optional(),
  everyDays: z.number().int().min(1).max(366).optional(),
  startDate: localDate,
}).refine((s) => (s.freq === 'weekly' ? s.weekday !== undefined : s.freq === 'monthly' ? s.day !== undefined : s.everyDays !== undefined), 'The schedule is incomplete');

const templateInput = z.object({
  id: uuid,
  name: z.string().trim().min(1).max(60),
  entries: z.array(entry).min(1).max(20),
  schedule: scheduleSchema.nullable().default(null),
  autoPost: z.boolean().default(false),
});

/** Templates (FR-TPL-1 to 3) and budgets (FR-BUD-1). */
@Controller()
export class PlansController {
  constructor(private readonly dbs: DbService, private readonly audit: AuditService) {}

  @Post('templates')
  @HttpCode(200)
  async createTemplate(@Auth() a: HouseholdAuth, @RequestId() rid: string, @Body() body: unknown) {
    const b = parse(templateInput, body);
    const ctx = ctxOf(a, rid);
    return this.dbs.write(ctx, async (tx) => {
      // A new schedule starts handling from the day before its start date.
      return (await createIdempotent(tx, ctx, this.audit, 'template', templates, { ...b, handledThrough: null })).row;
    });
  }

  @Patch('templates/:id')
  async updateTemplate(@Auth() a: HouseholdAuth, @RequestId() rid: string, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    const b = parse(templateInput.omit({ id: true }).partial().extend({ archived: z.boolean().optional() }), body);
    const ctx = ctxOf(a, rid);
    return this.dbs.write(ctx, async (tx) => {
      const before = await mustFind<TemplateRow>(tx, templates, a.householdId, id, 'Template');
      const patch: Record<string, unknown> = { ...b };
      if (b.schedule !== undefined && JSON.stringify(b.schedule) !== JSON.stringify(before.schedule)) patch['handledThrough'] = null;
      return patchRow(tx, ctx, this.audit, 'template', templates, before, patch);
    });
  }

  @Delete('templates/:id')
  async deleteTemplate(@Auth() a: HouseholdAuth, @RequestId() rid: string, @Param('id', ParseUUIDPipe) id: string) {
    const ctx = ctxOf(a, rid);
    await this.dbs.write(ctx, async (tx) => {
      if (!(await findOne(tx, templates, a.householdId, id, { includeDeleted: true }))) throw notFound('Template not found');
      await softDelete(tx, ctx, this.audit, 'template', templates, id);
    });
    return { ok: true };
  }

  /** Mark scheduled occurrences up to a date as handled (confirmed or skipped). */
  @Post('templates/:id/handled')
  @HttpCode(200)
  async handled(@Auth() a: HouseholdAuth, @RequestId() rid: string, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    const b = parse(z.object({ through: localDate, skipped: z.boolean().default(false) }), body);
    const ctx = ctxOf(a, rid);
    return this.dbs.write(ctx, async (tx) => {
      const before = await mustFind<TemplateRow>(tx, templates, a.householdId, id, 'Template');
      if (before.handledThrough && before.handledThrough >= b.through) return before;
      const row = await patchRow(tx, ctx, this.audit, 'template', templates, before, { handledThrough: b.through });
      if (b.skipped) await this.audit.note(tx, ctx, 'template', id, 'skip', { date: b.through });
      return row;
    });
  }

  /** Set a category's monthly limit from a month onwards (0 removes it). */
  @Put('budgets')
  async setBudget(@Auth() a: HouseholdAuth, @RequestId() rid: string, @Body() body: unknown) {
    const b = parse(z.object({ id: uuid.optional(), categoryId: uuid, fromMonth: localDate, limit: z.number().int().min(0) }), body);
    const ctx = ctxOf(a, rid);
    return this.dbs.write(ctx, async (tx) => {
      await mustFind(tx, categories, a.householdId, b.categoryId, 'Category');
      const existing = await tx.select().from(budgets)
        .where(and(eq(budgets.householdId, a.householdId), eq(budgets.categoryId, b.categoryId), eq(budgets.fromMonth, b.fromMonth), isNull(budgets.deletedAt))).limit(1);
      if (existing[0]) return patchRow(tx, ctx, this.audit, 'budget', budgets, existing[0], { limit: b.limit });
      return (await createIdempotent(tx, ctx, this.audit, 'budget', budgets, { id: b.id ?? randomUUID(), categoryId: b.categoryId, fromMonth: b.fromMonth, limit: b.limit })).row;
    });
  }
}
