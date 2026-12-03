import { Body, Controller, Get, HttpCode, Patch, Post } from '@nestjs/common';
import { and, asc, eq, isNull } from 'drizzle-orm';
import { z } from 'zod';
import type { Member } from '@wallet/shared';
import { AuditService } from '../common/audit.service';
import { Auth, OwnerOnly, parse, RequestId, type HouseholdAuth } from '../common/http';
import { ctxOf } from '../common/repo';
import { DbService, type DbOrTx } from '../db/db.service';
import { households, memberships, users } from '../db/schema';

export async function listMembers(db: DbOrTx, householdId: string): Promise<Member[]> {
  const rows = await db.select({ m: memberships, u: { name: users.name, email: users.email } }).from(memberships)
    .innerJoin(users, eq(users.id, memberships.userId))
    .where(and(eq(memberships.householdId, householdId), isNull(memberships.deletedAt)))
    .orderBy(asc(memberships.createdAt));
  return rows.map((r) => ({ userId: r.m.userId, name: r.u.name, email: r.u.email, role: r.m.role, joinedAt: r.m.createdAt }));
}

@Controller('household')
export class HouseholdController {
  constructor(private readonly dbs: DbService, private readonly audit: AuditService) {}

  @Get()
  async get(@Auth() a: HouseholdAuth) {
    const [h] = await this.dbs.db.select().from(households).where(eq(households.id, a.householdId));
    return { household: h, members: await listMembers(this.dbs.db, a.householdId) };
  }

  @OwnerOnly()
  @Patch()
  async update(@Auth() a: HouseholdAuth, @RequestId() rid: string, @Body() body: unknown) {
    const b = parse(z.object({
      name: z.string().trim().min(1).max(60).optional(),
      monthStartDay: z.number().int().min(1).max(31).optional(),
      weekStartDay: z.number().int().min(0).max(6).optional(),
    }), body);
    const ctx = ctxOf(a, rid);
    return this.dbs.write(ctx, async (tx) => {
      const [before] = await tx.select().from(households).where(eq(households.id, a.householdId));
      const changed = await this.audit.updated(tx, ctx, 'household', before, b);
      if (!changed.length) return before;
      const [after] = await tx.update(households).set({ ...b, updatedBy: a.userId }).where(eq(households.id, a.householdId)).returning();
      return after;
    });
  }

  @OwnerOnly()
  @Post('setup-complete')
  @HttpCode(200)
  async complete(@Auth() a: HouseholdAuth, @RequestId() rid: string) {
    await this.dbs.write(ctxOf(a, rid), async (tx) => {
      await tx.update(households).set({ setupCompletedAt: new Date().toISOString(), updatedBy: a.userId })
        .where(and(eq(households.id, a.householdId), isNull(households.setupCompletedAt)));
    });
    return { ok: true };
  }
}
