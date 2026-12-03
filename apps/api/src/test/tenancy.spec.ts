import type { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DbService } from '../db/db.service';
import { category, createAccount, otherHousehold, setupOwner, startApp, syncAll, truncate, type TestHousehold } from './helpers';

/**
 * NFR-SEC-2: one household can never read or change another's data.
 * Every route is listed in ROUTES with how it is covered, and the last test
 * fails when a new route is added without being listed here.
 */
type Ids = { account: string; category: string; item: string; txn: string; template: string; group: string; invite: string; member: string };

const ROUTES: Record<string, 'public' | 'self' | ((b: TestHousehold, ids: Ids) => Promise<void>)> = {
  'GET /api/health': 'public',
  'GET /api/version': 'public',
  'GET /api/auth/setup': 'public',
  'POST /api/auth/setup': 'public',
  'POST /api/auth/login': 'public',
  'POST /api/auth/verify': 'self',
  'POST /api/auth/totp/start': 'self',
  'POST /api/auth/totp/confirm': 'self',
  'GET /api/auth/me': 'self',
  'POST /api/auth/logout': 'self',
  'POST /api/auth/unlock': 'self',
  'POST /api/auth/password': 'self',
  'POST /api/auth/backup-codes': 'self',
  'GET /api/auth/security': 'self',
  'POST /api/auth/sessions/revoke-others': 'self',
  'GET /api/join/:token': 'public',
  'POST /api/join/:token': 'public',
  'GET /api/push/key': 'public',
  'POST /api/push/test': 'self',
  'POST /api/push/subscriptions': 'self',
  'DELETE /api/auth/sessions/:id': async (b) => {
    // Deleting an unknown or foreign session is a no-op that must not sign A out.
    await b.client.delete(`/auth/sessions/${randomUUID()}`).expect(404);
  },
  'GET /api/push/subscriptions/:id': async (b) => void (await b.client.get(`/push/subscriptions/${randomUUID()}`).expect(404)),
  'PATCH /api/push/subscriptions/:id': async (b) => void (await b.client.patch(`/push/subscriptions/${randomUUID()}`, { dailyNudge: true, dailyTime: '21:00', budgetAlerts: true, bills: true, weeklyReview: true }).expect(404)),
  'DELETE /api/push/subscriptions/:id': 'self',
  'POST /api/household/invites': 'self',
  'GET /api/household/invites': async (b, ids) => {
    const r = await b.client.get('/household/invites').expect(200);
    expect(r.body.map((x: { id: string }) => x.id)).not.toContain(ids.invite);
  },
  'DELETE /api/household/invites/:id': async (b, ids) => void (await b.client.delete(`/household/invites/${ids.invite}`).expect(404)),
  'POST /api/household/members/:userId/reset': async (b, ids) => void (await b.client.post(`/household/members/${ids.member}/reset`).expect(404)),
  'GET /api/household': async (b) => expect((await b.client.get('/household').expect(200)).body.household.name).toBe('Other home'),
  'PATCH /api/household': 'self',
  'POST /api/household/setup-complete': 'self',
  'GET /api/sync/changes': async (b, ids) => {
    const s = await syncAll(b.client);
    const all = JSON.stringify(s);
    for (const id of [ids.account, ids.category, ids.item, ids.txn, ids.template]) expect(all).not.toContain(id);
  },
  'GET /api/sync/events': 'self',
  'GET /api/history/:entityId': async (b, ids) => expect((await b.client.get(`/history/${ids.txn}`).expect(200)).body).toEqual([]),
  'GET /api/activity-log': async (b, ids) => expect(JSON.stringify((await b.client.get('/activity-log').expect(200)).body)).not.toContain(ids.txn),
  'POST /api/accounts': async (b, ids) => void (await b.client.post('/accounts', { id: ids.account, name: 'Mine', type: 'cash', openingBalance: 0, openingDate: '2026-12-01' }).expect(409)),
  'PATCH /api/accounts/:id': async (b, ids) => void (await b.client.patch(`/accounts/${ids.account}`, { name: 'Stolen' }).expect(404)),
  'POST /api/accounts/:id/reconcile': async (b, ids) => void (await b.client.post(`/accounts/${ids.account}/reconcile`, { txnId: randomUUID(), counted: 0 }).expect(404)),
  'POST /api/categories': async (b, ids) => void (await b.client.post('/categories', { id: ids.category, name: 'Mine', kind: 'expense' }).expect(409)),
  'PATCH /api/categories/:id': async (b, ids) => void (await b.client.patch(`/categories/${ids.category}`, { name: 'Stolen' }).expect(404)),
  'POST /api/categories/reorder': async (b, ids) => void (await b.client.post('/categories/reorder', { ids: [ids.category] }).expect(404)),
  'POST /api/categories/:id/merge': async (b, ids) => {
    const mine = await category(b.client, 'Clothing');
    await b.client.post(`/categories/${ids.category}/merge`, { intoId: mine.id }).expect(404);
    await b.client.post(`/categories/${mine.id}/merge`, { intoId: ids.category }).expect(404);
  },
  'PUT /api/categories/:id/fields': async (b, ids) => void (await b.client.put(`/categories/${ids.category}/fields`, { fields: [], totalRule: { kind: 'amount' } }).expect(404)),
  'POST /api/items': async (b, ids) => {
    await b.client.post('/items', { id: randomUUID(), categoryId: ids.category, name: 'X' }).expect(404);
    const mine = await category(b.client, 'Clothing');
    await b.client.post('/items', { id: ids.item, categoryId: mine.id, name: 'Y' }).expect(409);
  },
  'PATCH /api/items/:id': async (b, ids) => void (await b.client.patch(`/items/${ids.item}`, { name: 'Stolen' }).expect(404)),
  'POST /api/transactions/batch': async (b, ids) => {
    const mine = await createAccount(b.client);
    const cat = await category(b.client, 'Clothing');
    // Someone else's account, category or entry id.
    await b.client.post('/transactions/batch', { localDate: '2026-12-03', lines: [{ id: randomUUID(), type: 'expense', amount: 100, accountId: ids.account, categoryId: cat.id }] }).expect(400);
    await b.client.post('/transactions/batch', { localDate: '2026-12-03', lines: [{ id: randomUUID(), type: 'expense', amount: 100, accountId: mine.id, categoryId: ids.category }] }).expect(400);
    await b.client.post('/transactions/batch', { localDate: '2026-12-03', lines: [{ id: ids.txn, type: 'expense', amount: 100, accountId: mine.id, categoryId: cat.id }] }).expect(400);
  },
  'GET /api/transactions': async (b, ids) => expect(JSON.stringify((await b.client.get('/transactions').expect(200)).body)).not.toContain(ids.txn),
  'PATCH /api/transactions/:id': async (b, ids) => void (await b.client.patch(`/transactions/${ids.txn}`, { amount: 1 }).expect(404)),
  'DELETE /api/transactions/:id': async (b, ids) => void (await b.client.delete(`/transactions/${ids.txn}`).expect(404)),
  'POST /api/transactions/delete': async (b, ids) => void (await b.client.post('/transactions/delete', { ids: [ids.txn] }).expect(404)),
  'POST /api/transactions/:id/restore': async (b, ids) => void (await b.client.post(`/transactions/${ids.txn}/restore`).expect(404)),
  'PUT /api/transactions/split/:groupId': async (b, ids) => {
    const mine = await createAccount(b.client);
    const cat = await category(b.client, 'Clothing');
    // Group ids are per household: B's split with the same group id never touches A's parts.
    await b.client.put(`/transactions/split/${ids.group}`, { localDate: '2026-12-03', lines: [{ id: randomUUID(), type: 'expense', amount: 100, accountId: mine.id, categoryId: cat.id }] }).expect(200);
    await b.client.put(`/transactions/split/${ids.group}`, { localDate: '2026-12-03', lines: [{ id: randomUUID(), type: 'expense', amount: 100, accountId: mine.id, categoryId: cat.id }] }).expect(200);
    await b.client.post('/transactions/delete', { ids: (await syncAll(b.client)).transactions.map((t: { id: string }) => t.id) }).expect(200);
  },
  'POST /api/templates': async (b, ids) => void (await b.client.post('/templates', { id: ids.template, name: 'X', entries: [{ type: 'expense', amount: 1 }] }).expect(409)),
  'PATCH /api/templates/:id': async (b, ids) => void (await b.client.patch(`/templates/${ids.template}`, { name: 'Stolen' }).expect(404)),
  'DELETE /api/templates/:id': async (b, ids) => void (await b.client.delete(`/templates/${ids.template}`).expect(404)),
  'POST /api/templates/:id/handled': async (b, ids) => void (await b.client.post(`/templates/${ids.template}/handled`, { through: '2026-12-05', skipped: true }).expect(404)),
  'PUT /api/budgets': async (b, ids) => void (await b.client.put('/budgets', { categoryId: ids.category, fromMonth: '2026-12-01', limit: 1 }).expect(404)),
  'GET /api/reports/overview': async (b) => expect((await b.client.get('/reports/overview?date=2026-12-03').expect(200)).body.totals.expense).toBe(0),
  'GET /api/reports/summary': async (b) => expect((await b.client.get('/reports/summary?date=2026-12-03').expect(200)).body.totals.expense).toBe(0),
  'GET /api/reports/trends': async (b) => expect(JSON.stringify((await b.client.get('/reports/trends').expect(200)).body)).not.toContain('123456'),
  'GET /api/reports/week': async (b) => expect((await b.client.get('/reports/week?date=2026-12-03').expect(200)).body.spent).toBe(0),
  'POST /api/reports/week': 'self',
  'GET /api/reports/export.csv': async (b) => expect((await b.client.get('/reports/export.csv?date=2026-12-03').expect(200)).text).not.toContain('1,234.56'),
  'GET /api/reports/export.pdf': async (b) => void (await b.client.get('/reports/export.pdf?date=2026-12-03').expect(200)),
  'GET /api/export': async (b, ids) => {
    const r = await b.client.get('/export').buffer(true).parse((res, cb) => {
      const chunks: Buffer[] = [];
      res.on('data', (c: Buffer) => chunks.push(c));
      res.on('end', () => cb(null, Buffer.concat(chunks)));
    }).expect(200);
    const { unzipSync, strFromU8 } = await import('fflate');
    const files = unzipSync(new Uint8Array(r.body as Buffer));
    const all = Object.values(files).map((f) => strFromU8(f)).join('\n');
    expect(all).not.toContain(ids.txn);
    expect(all).not.toContain(ids.account);
  },
  'GET /api/backup': 'self',
  'POST /api/backup/run': 'self',
};

describe('tenancy (NFR-SEC-2)', () => {
  let app: INestApplication;
  let db: DbService;
  let a: TestHousehold;
  let b: TestHousehold;
  let ids: Ids;

  beforeAll(async () => {
    ({ app, db } = await startApp());
    await truncate(db);
    a = await setupOwner(app);
    b = await otherHousehold(app, db);
    const acc = await createAccount(a.client, { openingBalance: 123_456 });
    const cat = await category(a.client, 'Groceries');
    const item = (await a.client.post('/items', { id: randomUUID(), categoryId: cat.id, name: 'Secret item' }).expect(200)).body;
    const txn = randomUUID();
    await a.client.post('/transactions/batch', { localDate: '2026-12-03', lines: [{ id: txn, type: 'expense', amount: 123_456, accountId: acc.id, categoryId: cat.id, itemId: item.id }] }).expect(200);
    const group = randomUUID();
    await a.client.put(`/transactions/split/${group}`, { localDate: '2026-12-03', lines: [{ id: randomUUID(), type: 'expense', amount: 500, accountId: acc.id, categoryId: cat.id }] }).expect(200);
    const tpl = (await a.client.post('/templates', { id: randomUUID(), name: 'Rent', entries: [{ type: 'expense', amount: 1 }] }).expect(200)).body;
    const invite = (await a.client.post('/household/invites').expect(201)).body.invite.id;
    ids = { account: acc.id, category: cat.id, item: item.id, txn, template: tpl.id, group, invite, member: a.ownerId };
  });
  afterAll(async () => app.close());

  for (const [route, check] of Object.entries(ROUTES)) {
    if (typeof check !== 'function') continue;
    it(`B cannot reach A through ${route}`, async () => {
      await check(b, ids);
    });
  }

  it("A's data is unchanged afterwards", async () => {
    const s = await syncAll(a.client);
    expect(s.transactions.find((t: { id: string }) => t.id === ids.txn)).toMatchObject({ amount: 123_456, deletedAt: null });
    expect(s.accounts.find((x: { id: string }) => x.id === ids.account).name).toBe('Cash');
    expect(s.categories.find((x: { id: string }) => x.id === ids.category).name).toBe('Groceries');
    expect(s.transactions.filter((t: { splitGroupId: string }) => t.splitGroupId === ids.group)).toHaveLength(1);
    expect(s.templates.find((x: { id: string }) => x.id === ids.template).deletedAt).toBeNull();
    await a.client.get('/sync/changes').expect(200);
  });

  it('every route is listed in this test', () => {
    const router = (app.getHttpAdapter().getInstance() as { router?: { stack: Layer[] }; _router?: { stack: Layer[] } });
    const stack = (router.router ?? router._router)!.stack;
    const found = stack.filter((l) => l.route).flatMap((l) => Object.keys(l.route!.methods).filter((m) => m !== '_all').map((m) => `${m.toUpperCase()} ${l.route!.path}`));
    expect(found.length).toBeGreaterThan(50);
    const missing = found.filter((r) => !(r in ROUTES));
    expect(missing).toEqual([]);
  });
});

interface Layer {
  route?: { path: string; methods: Record<string, boolean> };
}
