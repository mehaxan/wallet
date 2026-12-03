import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { and, eq, gte, isNull, sql } from 'drizzle-orm';
import webpush from 'web-push';
import {
  budgetState, dueDates, formatTaka, monthPeriod, todayLocal, weekPeriod, addDays, DHAKA_OFFSET_MINUTES, type Schedule,
} from '@wallet/shared';
import { config } from '../config';
import { DbService } from '../db/db.service';
import { households, notificationsSent, pushSubscriptions, templates, transactions, type PushPrefs } from '../db/schema';
import { ReportsService } from '../reports/reports.service';

export const DEFAULT_PREFS: PushPrefs = { dailyNudge: false, dailyTime: '21:00', budgetAlerts: true, bills: true, weeklyReview: true };

interface Message {
  title: string;
  body: string;
  url: string;
  tag: string;
}

/** The payload shape the Angular service worker shows, and opens `url` on tap. */
export function toNgsw(msg: Message) {
  return {
    notification: {
      title: msg.title, body: msg.body, tag: msg.tag, icon: '/icons/icon-192.png', badge: '/icons/badge-72.png',
      data: { onActionClick: { default: { operation: 'navigateLastFocusedOrOpen', url: msg.url } } },
    },
  };
}

/** Current Asia/Dhaka time as "HH:MM". */
export function dhakaClock(now = new Date()): string {
  const t = new Date(now.getTime() + DHAKA_OFFSET_MINUTES * 60_000);
  return `${String(t.getUTCHours()).padStart(2, '0')}:${String(t.getUTCMinutes()).padStart(2, '0')}`;
}

/** Is `clock` within the 15-minute slot that starts at `time`? */
export function inSlot(clock: string, time: string): boolean {
  const m = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5));
  const d = m(clock) - m(time);
  return d >= 0 && d < 15;
}

/**
 * Web push reminders (FR-HAB-2, FR-BUD-2, FR-TPL-3). Messages follow the
 * voice rules: plain, calm, no guilt, no exclamation marks.
 */
@Injectable()
export class PushService {
  private readonly log = new Logger('Push');
  private configured = false;

  constructor(private readonly dbs: DbService, private readonly reports: ReportsService) {
    const c = config();
    if (c.VAPID_PUBLIC_KEY && c.VAPID_PRIVATE_KEY) {
      webpush.setVapidDetails(c.APP_URL.startsWith('http') ? c.APP_URL : `https://${c.APP_URL}`, c.VAPID_PUBLIC_KEY, c.VAPID_PRIVATE_KEY);
      this.configured = true;
    }
  }

  get enabled(): boolean {
    return this.configured;
  }

  /** Send once per key; returns false when it was already sent. */
  private async once(householdId: string, key: string): Promise<boolean> {
    const r = await this.dbs.db.insert(notificationsSent).values({ householdId, key }).onConflictDoNothing().returning({ key: notificationsSent.key });
    return r.length > 0;
  }

  private async send(sub: typeof pushSubscriptions.$inferSelect, msg: Message): Promise<void> {
    if (!this.configured) return;
    try {
      await webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, JSON.stringify(toNgsw(msg)), { TTL: 6 * 3600 });
      await this.dbs.db.update(pushSubscriptions).set({ lastSentAt: new Date().toISOString() }).where(eq(pushSubscriptions.id, sub.id));
    } catch (e) {
      const status = (e as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) await this.dbs.db.delete(pushSubscriptions).where(eq(pushSubscriptions.id, sub.id));
      else this.log.warn(`Push failed (${status ?? 'error'})`);
    }
  }

  private subs(householdId: string) {
    return this.dbs.db.select().from(pushSubscriptions).where(eq(pushSubscriptions.householdId, householdId));
  }

  /** After entries are saved: alert at 80% and 100% of a category limit, once per period. */
  async checkBudgets(householdId: string, categoryIds: string[]): Promise<void> {
    if (!this.configured || !categoryIds.length) return;
    const [h] = await this.dbs.db.select().from(households).where(eq(households.id, householdId));
    const period = monthPeriod(todayLocal(), h.monthStartDay);
    const rows = await this.reports.budgetsVsActual(householdId, period);
    const subs = (await this.subs(householdId)).filter((s) => s.prefs.budgetAlerts);
    if (!subs.length) return;
    for (const b of rows) {
      if (!categoryIds.includes(b.categoryId) || !b.limit) continue;
      const state = budgetState(b.spent, b.limit);
      if (state === 'ok') continue;
      const level = b.spent > b.limit ? 100 : 80;
      if (!(await this.once(householdId, `budget:${b.categoryId}:${period.start}:${level}`))) continue;
      const left = b.limit - b.spent;
      const msg: Message = level === 100
        ? { title: `${b.name} is over budget`, body: `${formatTaka(-left)} over this month.`, url: '/budgets', tag: `budget-${b.categoryId}` }
        : { title: `${b.name} is near its limit`, body: `${formatTaka(left)} left this month.`, url: '/budgets', tag: `budget-${b.categoryId}` };
      for (const s of subs) await this.send(s, msg);
    }
  }

  @Cron('*/15 * * * *', { name: 'push-reminders' })
  async tick(now = new Date()): Promise<void> {
    if (config().JOBS === 'false' || !this.configured) return;
    const clock = dhakaClock(now);
    const today = todayLocal(now);
    const all = await this.dbs.db.select().from(pushSubscriptions);
    const byHousehold = new Map<string, typeof all>();
    for (const s of all) byHousehold.set(s.householdId, [...(byHousehold.get(s.householdId) ?? []), s]);
    for (const [hh, subs] of byHousehold) {
      // Daily nudge: only if this person recorded nothing today.
      for (const s of subs.filter((x) => x.prefs.dailyNudge && inSlot(clock, x.prefs.dailyTime))) {
        const rec = await this.dbs.db.select({ n: sql<number>`count(*)::int` }).from(transactions)
          .where(and(eq(transactions.householdId, hh), eq(transactions.createdBy, s.userId), eq(transactions.localDate, today), isNull(transactions.deletedAt)));
        if (rec[0].n > 0) continue;
        if (!(await this.once(hh, `daily:${s.id}:${today}`))) continue;
        await this.send(s, { title: 'Anything to add for today?', body: 'A quick entry now keeps the month easy to read.', url: '/add?type=expense', tag: 'daily' });
      }
      // Due recurring entries, at 09:00.
      if (inSlot(clock, '09:00')) {
        const tpls = await this.dbs.db.select().from(templates).where(and(eq(templates.householdId, hh), isNull(templates.deletedAt), eq(templates.archived, false)));
        for (const t of tpls) {
          if (!t.schedule || t.autoPost) continue;
          const due = dueDates(t.schedule as Schedule, t.handledThrough, today);
          if (!due.includes(today) || !(await this.once(hh, `bill:${t.id}:${today}`))) continue;
          for (const s of subs.filter((x) => x.prefs.bills)) await this.send(s, { title: `${t.name} is due today`, body: 'Open Wallet to confirm or skip it.', url: '/more/templates', tag: `bill-${t.id}` });
        }
      }
      // Weekly review on the last evening of the week, 20:00.
      if (inSlot(clock, '20:00')) {
        const [h] = await this.dbs.db.select().from(households).where(eq(households.id, hh));
        const w = weekPeriod(today, h.weekStartDay);
        if (addDays(w.end, -1) === today && (await this.once(hh, `review:${w.start}`))) {
          for (const s of subs.filter((x) => x.prefs.weeklyReview)) await this.send(s, { title: 'Your weekly review is ready', body: 'Two minutes to look back at the week.', url: '/review', tag: 'review' });
        }
      }
    }
    // Keep the dedupe table small.
    await this.dbs.db.delete(notificationsSent).where(sql`${notificationsSent.sentAt} < now() - interval '120 days'`);
  }

  async test(householdId: string, userId: string): Promise<number> {
    const subs = (await this.subs(householdId)).filter((s) => s.userId === userId);
    for (const s of subs) await this.send(s, { title: 'Reminders are on', body: 'This is how reminders from Wallet will look.', url: '/more/reminders', tag: 'test' });
    return subs.length;
  }

  recentlyActive(householdId: string, since: string) {
    return this.dbs.db.select({ n: sql<number>`count(*)::int` }).from(transactions).where(and(eq(transactions.householdId, householdId), gte(transactions.createdAt, since)));
  }
}
