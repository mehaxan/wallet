import { Body, Controller, HttpCode, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { z } from 'zod';
import { ACCOUNT_TYPES, isLocalDate, toLocalDate } from '@wallet/shared';
import { AuditService } from '../common/audit.service';
import { Auth, badRequest, parse, RequestId, type HouseholdAuth } from '../common/http';
import { createIdempotent, ctxOf, mustFind, patchRow } from '../common/repo';
import { DbService } from '../db/db.service';
import { accounts } from '../db/schema';
import { accountBalances } from './balances';
import { TransactionsService } from './transactions.service';

const localDate = z.string().refine(isLocalDate, 'Not a date');
const money = z.number().int().refine(Number.isSafeInteger);

export const accountInput = z.object({
  id: z.string().uuid(),
  name: z.string().trim().min(1).max(40),
  type: z.enum(ACCOUNT_TYPES),
  openingBalance: money.default(0),
  openingDate: localDate.optional(),
  sortOrder: z.number().int().default(0),
});

const accountPatch = z.object({
  name: z.string().trim().min(1).max(40).optional(),
  type: z.enum(ACCOUNT_TYPES).optional(),
  openingBalance: money.optional(),
  openingDate: localDate.optional(),
  sortOrder: z.number().int().optional(),
  archived: z.boolean().optional(),
});

@Controller('accounts')
export class AccountsController {
  constructor(private readonly dbs: DbService, private readonly audit: AuditService, private readonly txns: TransactionsService) {}

  @Post()
  @HttpCode(200)
  async create(@Auth() a: HouseholdAuth, @RequestId() rid: string, @Body() body: unknown) {
    const b = parse(accountInput, body);
    return this.dbs.write(ctxOf(a, rid), async (tx) => {
      const { row } = await createIdempotent(tx, ctxOf(a, rid), this.audit, 'account', accounts, { ...b, openingDate: b.openingDate ?? toLocalDate(new Date()) });
      return row;
    });
  }

  @Patch(':id')
  async update(@Auth() a: HouseholdAuth, @RequestId() rid: string, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    const b = parse(accountPatch, body);
    return this.dbs.write(ctxOf(a, rid), async (tx) => {
      const before = await mustFind<typeof accounts.$inferSelect>(tx, accounts, a.householdId, id, 'Account');
      return patchRow(tx, ctxOf(a, rid), this.audit, 'account', accounts, before, b);
    });
  }

  /**
   * Cash reconciliation (FR-ACC-3): enter the counted cash; the difference
   * from the expected balance is saved as an Untracked entry.
   */
  @Post(':id/reconcile')
  @HttpCode(200)
  async reconcile(@Auth() a: HouseholdAuth, @RequestId() rid: string, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    const b = parse(z.object({ txnId: z.string().uuid(), counted: money, note: z.string().max(200).optional() }), body);
    return this.dbs.write(ctxOf(a, rid), async (tx) => {
      const acct = await mustFind<typeof accounts.$inferSelect>(tx, accounts, a.householdId, id, 'Account');
      const expected = (await accountBalances(tx, a.householdId)).get(acct.id) ?? acct.openingBalance;
      const diff = b.counted - expected;
      if (diff === 0) return { expected, counted: b.counted, difference: 0, transaction: null };
      const untracked = await this.txns.systemCategory(tx, a.householdId, 'untracked');
      if (!untracked) throw badRequest('The Untracked category is missing');
      const now = new Date();
      const [t] = await this.txns.createLines(tx, ctxOf(a, rid), {
        occurredAt: now.toISOString(), localDate: toLocalDate(now), cartId: null,
        lines: [{ id: b.txnId, type: diff < 0 ? 'expense' : 'income', amount: Math.abs(diff), accountId: acct.id, categoryId: untracked.id, note: b.note ?? 'Cash count' }],
      });
      return { expected, counted: b.counted, difference: diff, transaction: t };
    });
  }
}
