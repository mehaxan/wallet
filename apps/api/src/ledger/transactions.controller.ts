import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { z } from 'zod';
import { isLocalDate, TXN_TYPES, WHY_OPTIONS } from '@wallet/shared';
import { Auth, parse, RequestId, type HouseholdAuth } from '../common/http';
import { ctxOf } from '../common/repo';
import { DbService } from '../db/db.service';
import { PushService } from '../push/push.service';
import { TransactionsService } from './transactions.service';

const localDate = z.string().refine(isLocalDate, 'Not a date');
const uuid = z.string().uuid();
const fieldValue = z.union([z.string().max(200), z.number(), z.null()]);
const text = (max: number) => z.string().max(max).nullable().optional();

const line = z.object({
  id: uuid,
  type: z.enum(TXN_TYPES),
  amount: z.number().int().positive(),
  accountId: uuid,
  toAccountId: uuid.nullable().optional(),
  categoryId: uuid.nullable().optional(),
  itemId: uuid.nullable().optional(),
  fields: z.record(z.string(), fieldValue).optional(),
  fieldVersion: z.number().int().min(0).optional(),
  why: z.enum(WHY_OPTIONS).nullable().optional(),
  forWhom: text(60),
  occasion: text(60),
  note: text(500),
  tags: z.array(z.string().max(30)).max(10).optional(),
  splitGroupId: uuid.nullable().optional(),
  templateId: uuid.nullable().optional(),
  fee: z.object({ id: uuid, amount: z.number().int().positive() }).nullable().optional(),
});

export const batchSchema = z.object({
  cartId: uuid.nullable().optional(),
  localDate,
  occurredAt: z.string().datetime({ offset: true }).optional(),
  lines: z.array(line).min(1).max(50),
});

const patchSchema = line.omit({ id: true, fee: true, splitGroupId: true, templateId: true }).partial().extend({ localDate: localDate.optional() });

const csv = (s?: string) => (s ? s.split(',').map((x) => x.trim()).filter(Boolean) : undefined);

@Controller('transactions')
export class TransactionsController {
  constructor(private readonly dbs: DbService, private readonly txns: TransactionsService, private readonly push: PushService) {}

  private alert(householdId: string, rows: { categoryId: string | null; type: string }[]): void {
    const ids = [...new Set(rows.filter((r) => r.type === 'expense' && r.categoryId).map((r) => r.categoryId as string))];
    void this.push.checkBudgets(householdId, ids).catch(() => undefined);
  }

  /** Save a cart of lines at once (FR-TXN-8). Replays with the same ids are no-ops. */
  @Post('batch')
  @HttpCode(200)
  async batch(@Auth() a: HouseholdAuth, @RequestId() rid: string, @Body() body: unknown) {
    const b = parse(batchSchema, body);
    const ctx = ctxOf(a, rid);
    const rows = await this.dbs.write(ctx, (tx) => this.txns.createLines(tx, ctx, { ...b, cartId: b.cartId ?? null }));
    this.alert(a.householdId, rows);
    return { transactions: rows };
  }

  @Get()
  async list(@Auth() a: HouseholdAuth, @Query() q: Record<string, string | undefined>) {
    const rows = await this.txns.search(this.dbs.db, a.householdId, {
      from: q['from'] && isLocalDate(q['from']) ? q['from'] : undefined,
      to: q['to'] && isLocalDate(q['to']) ? q['to'] : undefined,
      q: q['q'],
      categoryIds: csv(q['categoryIds']),
      accountIds: csv(q['accountIds']),
      itemIds: csv(q['itemIds']),
      userIds: csv(q['userIds']),
      types: csv(q['types']) as never,
      why: csv(q['why']),
      tags: csv(q['tags']),
      minAmount: q['minAmount'] ? Number(q['minAmount']) : undefined,
      maxAmount: q['maxAmount'] ? Number(q['maxAmount']) : undefined,
      includeDeleted: q['includeDeleted'] === 'true',
      before: q['before'],
      limit: q['limit'] ? Number(q['limit']) : undefined,
    });
    return { transactions: rows };
  }

  @Patch(':id')
  async update(@Auth() a: HouseholdAuth, @RequestId() rid: string, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    const b = parse(patchSchema, body);
    const ctx = ctxOf(a, rid);
    const row = await this.dbs.write(ctx, (tx) => this.txns.update(tx, ctx, id, b));
    this.alert(a.householdId, [row]);
    return row;
  }

  @Delete(':id')
  async remove(@Auth() a: HouseholdAuth, @RequestId() rid: string, @Param('id', ParseUUIDPipe) id: string) {
    const ctx = ctxOf(a, rid);
    return { deleted: await this.dbs.write(ctx, (tx) => this.txns.remove(tx, ctx, [id])) };
  }

  /** Undo a whole cart, or delete several entries at once. */
  @Post('delete')
  @HttpCode(200)
  async removeMany(@Auth() a: HouseholdAuth, @RequestId() rid: string, @Body() body: unknown) {
    const b = parse(z.object({ ids: z.array(uuid).min(1).max(100) }), body);
    const ctx = ctxOf(a, rid);
    return { deleted: await this.dbs.write(ctx, (tx) => this.txns.remove(tx, ctx, b.ids)) };
  }

  @Post(':id/restore')
  @HttpCode(200)
  async restore(@Auth() a: HouseholdAuth, @RequestId() rid: string, @Param('id', ParseUUIDPipe) id: string) {
    const ctx = ctxOf(a, rid);
    return this.dbs.write(ctx, (tx) => this.txns.restore(tx, ctx, id));
  }

  @Put('split/:groupId')
  async split(@Auth() a: HouseholdAuth, @RequestId() rid: string, @Param('groupId', ParseUUIDPipe) groupId: string, @Body() body: unknown) {
    const b = parse(batchSchema, body);
    const ctx = ctxOf(a, rid);
    const rows = await this.dbs.write(ctx, (tx) => this.txns.replaceSplit(tx, ctx, groupId, { ...b, cartId: b.cartId ?? null }));
    return { transactions: rows };
  }
}
