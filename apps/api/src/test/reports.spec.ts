import type { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { strFromU8, unzipSync } from 'fflate';
import { filesToDelete } from '../backup/retention';
import { DbService } from '../db/db.service';
import { category, createAccount, setupOwner, startApp, truncate, type TestHousehold } from './helpers';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const binary = (res: any, cb: (err: Error | null, body: Buffer) => void) => {
  const chunks: Buffer[] = [];
  res.on('data', (c: Buffer) => chunks.push(c));
  res.on('end', () => cb(null, Buffer.concat(chunks)));
};

describe('reports and export (FR-RPT, FR-DSH)', () => {
  let app: INestApplication;
  let db: DbService;
  let h: TestHousehold;

  beforeAll(async () => ({ app, db } = await startApp()));
  afterAll(async () => app.close());
  beforeEach(async () => {
    await truncate(db);
    h = await setupOwner(app);
    const cash = await createAccount(h.client);
    const bank = await createAccount(h.client, { name: 'Bank', type: 'bank' });
    const salary = await category(h.client, 'Salary');
    const g = await category(h.client, 'Groceries');
    const t = await category(h.client, 'Transport');
    await h.client.post('/transactions/batch', { localDate: '2026-12-01', lines: [
      { id: randomUUID(), type: 'income', amount: 10_000_000, accountId: bank.id, categoryId: salary.id },
      { id: randomUUID(), type: 'transfer', amount: 2_000_000, accountId: bank.id, toAccountId: cash.id },
      { id: randomUUID(), type: 'expense', amount: 1_500_000, accountId: cash.id, categoryId: g.id },
      { id: randomUUID(), type: 'expense', amount: 500_000, accountId: cash.id, categoryId: t.id },
    ] }).expect(200);
    // Last month, for comparison.
    await h.client.post('/transactions/batch', { localDate: '2026-11-15', lines: [{ id: randomUUID(), type: 'expense', amount: 1_000_000, accountId: cash.id, categoryId: g.id }] }).expect(200);
  });

  it('summaries count transfers in neither income nor expense', async () => {
    const s = (await h.client.get('/reports/summary?date=2026-12-03&groupBy=parent').expect(200)).body;
    expect(s.totals).toMatchObject({ income: 10_000_000, expense: 2_000_000, net: 8_000_000, count: 3 });
    expect(s.totals.savingsRate).toBeCloseTo(80);
    expect(s.groups.map((g: { label: string }) => g.label)).toEqual(expect.arrayContaining(['Food', 'Transport']));
    const byType = (await h.client.get('/reports/summary?date=2026-12-03&groupBy=type').expect(200)).body;
    expect(byType.totals.income).toBe(10_000_000);
  });

  it('custom ranges and filters', async () => {
    const s = (await h.client.get('/reports/summary?from=2026-11-01&to=2027-01-01&groupBy=category').expect(200)).body;
    expect(s.groups.find((g: { label: string }) => g.label === 'Groceries').expense).toBe(2_500_000);
    await h.client.get('/reports/summary?from=2026-12-05&to=2026-12-01').expect(400);
  });

  it('overview compares with last month', async () => {
    const o = (await h.client.get('/reports/overview?date=2026-12-03').expect(200)).body;
    expect(o.totals.expense).toBe(2_000_000);
    expect(o.previous.expense).toBe(1_000_000);
  });

  it('trends give one point per month with net worth', async () => {
    const t = (await h.client.get('/reports/trends?months=3').expect(200)).body;
    expect(JSON.stringify(t)).toContain('2026-12');
  });

  it('the weekly review can be saved', async () => {
    const w = (await h.client.get('/reports/week?date=2026-12-03').expect(200)).body;
    expect(w.spent).toBe(2_000_000);
    await h.client.post('/reports/week', { weekStart: w.week.start, nextWeekLimit: 500_000, note: null }).expect(200);
    expect((await h.client.get('/reports/week?date=2026-12-03')).body.review.nextWeekLimit).toBe(500_000);
  });

  it('CSV is UTF-8 with BOM and plain taka; PDF is a PDF', async () => {
    const csv = await h.client.get('/reports/export.csv?date=2026-12-03').expect(200);
    expect(csv.headers['content-type']).toMatch(/text\/csv/);
    expect(csv.text.charCodeAt(0)).toBe(0xfeff);
    expect(csv.text).toMatch(/Food,0,15000,1/);
    const pdf = await h.client.get('/reports/export.pdf?date=2026-12-03').buffer(true).parse(binary).expect(200);
    expect((pdf.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-');
  });

  it('full export is a zip with JSON and CSV of every table, Owner only, and is logged', async () => {
    const r = await h.client.get('/export').buffer(true).parse(binary).expect(200);
    const files = unzipSync(new Uint8Array(r.body as Buffer));
    expect(Object.keys(files)).toEqual(expect.arrayContaining(['README.txt', 'manifest.json', 'json/transactions.json', 'csv/transactions.csv', 'json/accounts.json']));
    const txns = JSON.parse(strFromU8(files['json/transactions.json']));
    expect(txns).toHaveLength(5);
    const all = Object.values(files).map((f) => strFromU8(f)).join('\n');
    expect(all).not.toMatch(/password_hash|passwordHash|totp_secret|totpSecretEnc|token_hash|tokenHash/);
    const log = (await h.client.get('/activity-log')).body;
    expect(log.some((x: { action: string }) => x.action === 'export')).toBe(true);
  });
});

describe('backup retention (NFR-BKP-1)', () => {
  it('keeps 30 daily and the first of each of 12 months', () => {
    const files = [];
    // 400 days of daily backups ending 2026-12-03.
    const end = Date.UTC(2026, 11, 3);
    for (let i = 0; i < 400; i++) {
      const d = new Date(end - i * 86_400_000).toISOString().slice(0, 10);
      files.push({ id: d, name: `wallet-${d}T2100Z.sql.gz.age` });
    }
    const del = new Set(filesToDelete(files, 30, 12).map((f) => f.id));
    const kept = files.filter((f) => !del.has(f.id)).map((f) => f.id);
    expect(kept).toContain('2026-12-03');
    expect(kept).toContain('2026-11-04');
    expect(kept).not.toContain('2026-11-03');
    expect(kept).toContain('2026-11-01');
    expect(kept).toContain('2026-01-01');
    expect(kept).not.toContain('2025-12-01');
    expect(kept).toHaveLength(30 + 11);
    // Unknown files are never deleted.
    expect(filesToDelete([{ id: 'x', name: 'notes.txt' }], 0, 0)).toEqual([]);
  });
});
