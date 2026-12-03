import { Body, Controller, Get, HttpCode, Post, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { z } from 'zod';
import { isLocalDate, monthPeriod, todayLocal, weekPeriod, type Period } from '@wallet/shared';
import { Auth, badRequest, parse, type HouseholdAuth } from '../common/http';
import { VERSION_INFO } from '../version.generated';
import { GROUPS, ReportsService, type GroupBy } from './reports.service';
import { reportCsv, reportPdf } from './render';

@Controller('reports')
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  private async period(a: HouseholdAuth, q: Record<string, string | undefined>): Promise<Period> {
    if (q['from'] && q['to']) {
      if (!isLocalDate(q['from']) || !isLocalDate(q['to']) || q['from'] >= q['to']) throw badRequest('Pick a valid date range');
      return { start: q['from'], end: q['to'] };
    }
    const h = await this.reports.household(a.householdId);
    const date = q['date'] && isLocalDate(q['date']) ? q['date'] : todayLocal();
    if (q['range'] === 'year') return { start: `${date.slice(0, 4)}-01-01`, end: `${Number(date.slice(0, 4)) + 1}-01-01` };
    if (q['range'] === 'week') return weekPeriod(date, h.weekStartDay);
    return monthPeriod(date, h.monthStartDay);
  }

  private groupBy(v?: string): GroupBy {
    return (GROUPS as readonly string[]).includes(v ?? '') ? (v as GroupBy) : 'parent';
  }

  @Get('overview')
  overview(@Auth() a: HouseholdAuth, @Query('date') date?: string) {
    return this.reports.overview(a.householdId, date && isLocalDate(date) ? date : todayLocal());
  }

  @Get('summary')
  async summary(@Auth() a: HouseholdAuth, @Query() q: Record<string, string | undefined>) {
    return this.reports.summary(a.householdId, await this.period(a, q), this.groupBy(q['groupBy']), { categoryId: q['categoryId'], itemId: q['itemId'] });
  }

  @Get('trends')
  trends(@Auth() a: HouseholdAuth, @Query('months') months?: string) {
    const n = Number(months ?? 6);
    return this.reports.trends(a.householdId, [3, 6, 12, 24].includes(n) ? n : 6);
  }

  @Get('week')
  week(@Auth() a: HouseholdAuth, @Query('date') date?: string) {
    return this.reports.week(a.householdId, date && isLocalDate(date) ? date : todayLocal());
  }

  @Post('week')
  @HttpCode(200)
  async saveWeek(@Auth() a: HouseholdAuth, @Body() body: unknown) {
    const b = parse(z.object({ weekStart: z.string().refine(isLocalDate), nextWeekLimit: z.number().int().min(0).nullable(), note: z.string().max(500).nullable().default(null) }), body);
    await this.reports.saveReview(a.householdId, a.userId, b.weekStart, b.nextWeekLimit, b.note);
    return { ok: true };
  }

  /** CSV of the report view, UTF-8 with BOM so Excel shows ৳ correctly. */
  @Get('export.csv')
  async csv(@Auth() a: HouseholdAuth, @Query() q: Record<string, string | undefined>, @Res() res: Response) {
    const s = await this.reports.summary(a.householdId, await this.period(a, q), this.groupBy(q['groupBy']), { categoryId: q['categoryId'], itemId: q['itemId'] });
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="wallet-report-${s.period.start}-to-${s.period.end}.csv"`);
    res.send(reportCsv(s));
  }

  @Get('export.pdf')
  async pdf(@Auth() a: HouseholdAuth, @Query() q: Record<string, string | undefined>, @Res() res: Response) {
    const period = await this.period(a, q);
    const h = await this.reports.household(a.householdId);
    const s = await this.reports.summary(a.householdId, period, this.groupBy(q['groupBy']), { categoryId: q['categoryId'], itemId: q['itemId'] });
    const byPerson = await this.reports.summary(a.householdId, period, 'user');
    const buf = await reportPdf({ householdName: h.name, summary: s, byPerson, version: `v${VERSION_INFO.version} (${VERSION_INFO.sha})` });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="wallet-report-${s.period.start}-to-${s.period.end}.pdf"`);
    res.send(buf);
  }
}
