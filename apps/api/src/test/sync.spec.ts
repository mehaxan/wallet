import type { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { addDays, todayLocal } from '@wallet/shared';
import { DbService } from '../db/db.service';
import { EventsService } from '../common/events.service';
import { category, createAccount, setupOwner, startApp, syncAll, truncate, type TestHousehold } from './helpers';

describe('sync (FR-HHD-2, NFR-OFL)', () => {
  let app: INestApplication;
  let db: DbService;
  let h: TestHousehold;

  beforeAll(async () => ({ app, db } = await startApp()));
  afterAll(async () => app.close());
  beforeEach(async () => {
    await truncate(db);
    h = await setupOwner(app);
  });

  it('a full snapshot holds settings and 90 days of entries; the cursor covers older ones', async () => {
    const cash = await createAccount(h.client, { openingDate: '2020-01-01' });
    const g = await category(h.client, 'Groceries');
    const today = todayLocal();
    await h.client.post('/transactions/batch', { localDate: addDays(today, -200), lines: [{ id: randomUUID(), type: 'expense', amount: 100, accountId: cash.id, categoryId: g.id }] }).expect(200);
    await h.client.post('/transactions/batch', { localDate: today, lines: [{ id: randomUUID(), type: 'expense', amount: 200, accountId: cash.id, categoryId: g.id }] }).expect(200);
    const s = await syncAll(h.client);
    expect(s.full).toBe(true);
    expect(s.transactions).toHaveLength(1);
    expect(s.balances[cash.id]).toBe(-300);
    expect(s.household.name).toBe('Home');
    expect(s.members).toHaveLength(1);
    const d = (await h.client.get(`/sync/changes?since=${s.rev}`).expect(200)).body;
    expect(d.full).toBe(false);
    expect(d.transactions).toHaveLength(0);
    expect(d.rev).toBe(s.rev);
  });

  it('deltas carry only what changed, including deletions', async () => {
    const cash = await createAccount(h.client);
    const g = await category(h.client, 'Groceries');
    const id = randomUUID();
    await h.client.post('/transactions/batch', { localDate: '2026-12-03', lines: [{ id, type: 'expense', amount: 100, accountId: cash.id, categoryId: g.id }] }).expect(200);
    const s1 = await syncAll(h.client);
    await h.client.patch(`/accounts/${cash.id}`, { name: 'Wallet cash' }).expect(200);
    const d1 = (await h.client.get(`/sync/changes?since=${s1.rev}`)).body;
    expect(d1.accounts).toHaveLength(1);
    expect(d1.categories).toHaveLength(0);
    expect(d1.transactions).toHaveLength(0);
    expect(d1.rev).toBeGreaterThan(s1.rev);
    await h.client.delete(`/transactions/${id}`).expect(200);
    const d2 = (await h.client.get(`/sync/changes?since=${d1.rev}`)).body;
    expect(d2.transactions).toHaveLength(1);
    expect(d2.transactions[0].deletedAt).not.toBeNull();
    // Full snapshots leave deleted rows out.
    expect((await syncAll(h.client)).transactions).toHaveLength(0);
  });

  it('a second member sees the first member’s change on the next pull', async () => {
    const cash = await createAccount(h.client);
    const inv = await h.client.post('/household/invites').expect(201);
    const { Client, PASSWORD, totpCode } = await import('./helpers');
    const m = new Client(app);
    await m.post(`/join/${inv.body.url.split('/join/')[1]}`, { name: 'Member', email: 'member@example.com', password: PASSWORD }).expect(200);
    const st = await m.post('/auth/totp/start').expect(200);
    await m.post('/auth/totp/confirm', { code: totpCode(st.body.secret) }).expect(200);
    const s = await syncAll(m);
    expect(s.members).toHaveLength(2);
    const g = await category(m, 'Groceries');
    await m.post('/transactions/batch', { localDate: '2026-12-03', lines: [{ id: randomUUID(), type: 'expense', amount: 4_500, accountId: cash.id, categoryId: g.id }] }).expect(200);
    const d = (await h.client.get(`/sync/changes?since=${s.rev}`)).body;
    expect(d.transactions).toHaveLength(1);
    expect(d.transactions[0].createdBy).not.toBe(h.ownerId);
  });

  it('every committed write pokes the household’s devices', async () => {
    const events = app.get(EventsService);
    const got: string[] = [];
    const off = events.subscribe(h.householdId, 'listener', (e) => got.push(e.type));
    await createAccount(h.client);
    off();
    expect(got).toContain('changed');
  });

  it('rejects a bad cursor', async () => {
    await h.client.get('/sync/changes?since=-1').expect(400);
    await h.client.get('/sync/changes?since=abc').expect(400);
  });

  it('idempotency key replays the first response', async () => {
    const id = randomUUID();
    const key = randomUUID();
    const body = { id, name: 'Bank', type: 'bank', openingBalance: 0, openingDate: '2026-12-01' };
    const r1 = await h.client.post('/accounts', body).set('idempotency-key', key).expect(200);
    const r2 = await h.client.post('/accounts', { ...body, name: 'Changed' }).set('idempotency-key', key).expect(200);
    expect(r2.body).toEqual(r1.body);
  });
});
