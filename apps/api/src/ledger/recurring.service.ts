import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { and, eq, isNull } from 'drizzle-orm';
import { createHash } from 'node:crypto';
import { dueDates, todayLocal, type Schedule } from '@wallet/shared';
import { config } from '../config';
import { AuditService } from '../common/audit.service';
import { patchRow } from '../common/repo';
import { DbService } from '../db/db.service';
import { memberships, templates } from '../db/schema';
import { TransactionsService } from './transactions.service';

/** A stable UUID for (template, date, line) so the job can run twice safely. */
export function occurrenceId(templateId: string, date: string, index: number): string {
  const h = createHash('sha256').update(`${templateId}:${date}:${index}`).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-${((parseInt(h[16], 16) & 0x3) | 0x8).toString(16)}${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

/**
 * Auto-posting of recurring templates (FR-TPL-3). By default templates only
 * remind (the web app shows them as Due); templates with autoPost on are
 * saved by this job every morning at 08:00 Asia/Dhaka.
 */
@Injectable()
export class RecurringService {
  private readonly log = new Logger('Recurring');

  constructor(private readonly dbs: DbService, private readonly txns: TransactionsService, private readonly audit: AuditService) {}

  @Cron('0 2 * * *', { name: 'auto-post', timeZone: 'UTC' })
  async scheduled(): Promise<void> {
    if (config().JOBS === 'false') return;
    const n = await this.postDue();
    if (n) this.log.log(`Auto-posted ${n} recurring entries`);
  }

  /** Post every due occurrence of auto-post templates. Returns the number of entries saved. */
  async postDue(today = todayLocal()): Promise<number> {
    const rows = await this.dbs.db.select().from(templates).where(and(eq(templates.autoPost, true), eq(templates.archived, false), isNull(templates.deletedAt)));
    let saved = 0;
    for (const t of rows) {
      if (!t.schedule) continue;
      const owner = await this.dbs.db.select({ userId: memberships.userId }).from(memberships)
        .where(and(eq(memberships.householdId, t.householdId), eq(memberships.role, 'owner'), isNull(memberships.deletedAt))).limit(1);
      if (!owner[0]) continue;
      const ctx = { householdId: t.householdId, userId: owner[0].userId, requestId: 'recurring' };
      for (const date of dueDates(t.schedule as Schedule, t.handledThrough, today)) {
        try {
          await this.dbs.write(ctx, async (tx) => {
            const lines = t.entries.filter((e) => e.accountId && e.amount > 0).map((e, i) => ({
              id: occurrenceId(t.id, date, i), type: e.type, amount: e.amount, accountId: e.accountId!, toAccountId: e.toAccountId,
              categoryId: e.categoryId, itemId: e.itemId, fields: e.fields, note: e.note, templateId: t.id,
            }));
            if (lines.length) saved += (await this.txns.createLines(tx, ctx, { localDate: date, cartId: occurrenceId(t.id, date, 999), lines })).length;
            const [cur] = await tx.select().from(templates).where(eq(templates.id, t.id));
            if (!cur.handledThrough || cur.handledThrough < date) await patchRow(tx, ctx, this.audit, 'template', templates, cur, { handledThrough: date });
          });
        } catch (e) {
          this.log.error(`Template ${t.id} on ${date} failed: ${(e as Error).message}`);
          break;
        }
      }
    }
    return saved;
  }
}
