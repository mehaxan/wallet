import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { config } from '../config';
import { Auth, notFound, parse, type HouseholdAuth } from '../common/http';
import { DbService } from '../db/db.service';
import { pushSubscriptions } from '../db/schema';
import { DEFAULT_PREFS, PushService } from './push.service';

const prefs = z.object({
  dailyNudge: z.boolean(),
  dailyTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  budgetAlerts: z.boolean(),
  bills: z.boolean(),
  weeklyReview: z.boolean(),
});

@Controller('push')
export class PushController {
  constructor(private readonly dbs: DbService, private readonly push: PushService) {}

  @Get('key')
  key() {
    return { enabled: this.push.enabled, publicKey: config().VAPID_PUBLIC_KEY ?? null };
  }

  /** Register this device; settings are per device (turning one off stops it here only). */
  @Post('subscriptions')
  @HttpCode(200)
  async subscribe(@Auth() a: HouseholdAuth, @Body() body: unknown) {
    const b = parse(z.object({
      id: z.string().uuid(),
      subscription: z.object({ endpoint: z.string().url().max(1000), keys: z.object({ p256dh: z.string().max(200), auth: z.string().max(100) }) }),
      prefs: prefs.optional(),
    }), body);
    const values = { id: b.id, householdId: a.householdId, userId: a.userId, endpoint: b.subscription.endpoint, p256dh: b.subscription.keys.p256dh, auth: b.subscription.keys.auth, prefs: b.prefs ?? DEFAULT_PREFS };
    const [row] = await this.dbs.db.insert(pushSubscriptions).values(values)
      .onConflictDoUpdate({ target: pushSubscriptions.endpoint, set: { id: b.id, householdId: a.householdId, userId: a.userId, p256dh: values.p256dh, auth: values.auth, ...(b.prefs ? { prefs: b.prefs } : {}) } })
      .returning();
    return { id: row.id, prefs: row.prefs };
  }

  @Get('subscriptions/:id')
  async get(@Auth() a: HouseholdAuth, @Param('id', ParseUUIDPipe) id: string) {
    const [row] = await this.dbs.db.select().from(pushSubscriptions).where(and(eq(pushSubscriptions.id, id), eq(pushSubscriptions.userId, a.userId)));
    if (!row) throw notFound('This device is not registered');
    return { id: row.id, prefs: row.prefs };
  }

  @Patch('subscriptions/:id')
  async update(@Auth() a: HouseholdAuth, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    const p = parse(prefs, body);
    const [row] = await this.dbs.db.update(pushSubscriptions).set({ prefs: p }).where(and(eq(pushSubscriptions.id, id), eq(pushSubscriptions.userId, a.userId))).returning();
    if (!row) throw notFound('This device is not registered');
    return { id: row.id, prefs: row.prefs };
  }

  @Delete('subscriptions/:id')
  async remove(@Auth() a: HouseholdAuth, @Param('id', ParseUUIDPipe) id: string) {
    await this.dbs.db.delete(pushSubscriptions).where(and(eq(pushSubscriptions.id, id), eq(pushSubscriptions.userId, a.userId)));
    return { ok: true };
  }

  @Post('test')
  @HttpCode(200)
  async test(@Auth() a: HouseholdAuth) {
    return { sent: await this.push.test(a.householdId, a.userId) };
  }
}
