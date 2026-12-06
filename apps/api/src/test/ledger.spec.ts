import type { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { todayLocal } from '@wallet/shared';
import { DbService } from '../db/db.service';
import { RecurringService } from '../ledger/recurring.service';
import { category, createAccount, setupOwner, startApp, syncAll, truncate, type TestHousehold } from './helpers';

const D = '2026-12-03';

describe('ledger (FR-TXN, FR-ACC, FR-CAT, FR-ITM-8/9, FR-TPL, FR-BUD)', () => {
  let app: INestApplication;
  let db: DbService;
  let h: TestHousehold;

  beforeAll(async () => ({ app, db } = await startApp()));
  afterAll(async () => app.close());
  beforeEach(async () => {
    await truncate(db);
    h = await setupOwner(app);
  });

  const line = (o: Record<string, unknown>) => ({ id: randomUUID(), type: 'expense', amount: 10_000, ...o });

  it('saves a cart as separate entries with correct totals, and replays are no-ops', async () => {
    const cash = await createAccount(h.client, { openingBalance: 500_000 });
    const groceries = await category(h.client, 'Groceries');
    const transport = await category(h.client, 'Transport');
    const eating = await category(h.client, 'Eating out');
    const sync = await syncAll(h.client);
    const rickshaw = sync.items.find((i: { name: string }) => i.name === 'Rickshaw');
    const cart = {
      cartId: randomUUID(), localDate: D,
      lines: [
        line({ accountId: cash.id, categoryId: groceries.id, amount: 9_000, fields: { quantity: '1.5', unit: 'kg', unit_price: 6_000 } }),
        line({ accountId: cash.id, categoryId: transport.id, itemId: rickshaw.id, amount: 6_000, fields: { from: 'Mirpur', to: 'Farmgate', fare: 3_000, people: 2 } }),
        line({ accountId: cash.id, categoryId: eating.id, amount: 25_000, why: 'want' }),
      ],
    };
    const r = await h.client.post('/transactions/batch', cart).expect(200);
    expect(r.body.transactions).toHaveLength(3);
    const again = await h.client.post('/transactions/batch', cart).expect(200);
    expect(again.body.transactions.map((t: { id: string }) => t.id)).toEqual(r.body.transactions.map((t: { id: string }) => t.id));
    const s = await syncAll(h.client);
    expect(s.transactions).toHaveLength(3);
    expect(s.balances[cash.id]).toBe(500_000 - 40_000);
  });

  it('rejects an amount that does not match the category fields, and unknown fields', async () => {
    const cash = await createAccount(h.client);
    const transport = await category(h.client, 'Transport');
    const bad = await h.client.post('/transactions/batch', { localDate: D, lines: [line({ accountId: cash.id, categoryId: transport.id, amount: 5_000, fields: { fare: 3_000, people: 2 } })] }).expect(400);
    expect(bad.body.error.message).toMatch(/does not match/);
    await h.client.post('/transactions/batch', { localDate: D, lines: [line({ accountId: cash.id, categoryId: transport.id, fields: { colour: 'red' } })] }).expect(400);
    // Category + amount alone is always fine.
    await h.client.post('/transactions/batch', { localDate: D, lines: [line({ accountId: cash.id, categoryId: transport.id })] }).expect(200);
  });

  it('a whole cart fails together', async () => {
    const cash = await createAccount(h.client);
    const g = await category(h.client, 'Groceries');
    await h.client.post('/transactions/batch', { localDate: D, lines: [line({ accountId: cash.id, categoryId: g.id }), line({ accountId: cash.id, categoryId: randomUUID() })] }).expect(400);
    expect((await syncAll(h.client)).transactions).toHaveLength(0);
  });

  it('transfers move money without income or expense; the fee is a linked expense in Fees', async () => {
    const bank = await createAccount(h.client, { name: 'Bank', type: 'bank', openingBalance: 1_000_000 });
    const bkash = await createAccount(h.client, { name: 'bKash', type: 'mobile_wallet' });
    const cash = await createAccount(h.client, { name: 'Cash' });
    await h.client.post('/transactions/batch', { localDate: D, lines: [line({ type: 'transfer', accountId: bank.id, toAccountId: bkash.id, amount: 300_000 })] }).expect(200);
    const tid = randomUUID();
    await h.client.post('/transactions/batch', { localDate: D, lines: [{ id: tid, type: 'transfer', accountId: bkash.id, toAccountId: cash.id, amount: 100_000, fee: { id: randomUUID(), amount: 1_850 } }] }).expect(200);
    let s = await syncAll(h.client);
    expect(s.balances[bank.id]).toBe(700_000);
    expect(s.balances[bkash.id]).toBe(300_000 - 100_000 - 1_850);
    expect(s.balances[cash.id]).toBe(100_000);
    const fee = s.transactions.find((t: { feeForId: string }) => t.feeForId === tid);
    expect(fee.categoryId).toBe((await category(h.client, 'Fees')).id);
    const overview = await h.client.get(`/reports/overview?date=${D}`).expect(200);
    expect(overview.body.totals).toMatchObject({ income: 0, expense: 1_850 });
    // Deleting the transfer removes its fee too.
    await h.client.delete(`/transactions/${tid}`).expect(200);
    s = await syncAll(h.client);
    expect(s.balances[bkash.id]).toBe(300_000);
  });

  it('credit cards go negative: what is owed', async () => {
    const card = await createAccount(h.client, { name: 'Card', type: 'credit_card' });
    const g = await category(h.client, 'Clothing');
    await h.client.post('/transactions/batch', { localDate: D, lines: [line({ accountId: card.id, categoryId: g.id, amount: 500_000 })] }).expect(200);
    expect((await syncAll(h.client)).balances[card.id]).toBe(-500_000);
  });

  it('loans and dues (FR-ACC-5): lending and repaying are transfers; buying on credit is the only spending', async () => {
    const cash = await createAccount(h.client, { name: 'Cash', openingBalance: 1_000_000 });
    const friend = await createAccount(h.client, { name: 'Friend', type: 'loan' });
    const shop = await createAccount(h.client, { name: 'Corner shop', type: 'loan', openingBalance: -40_000 });
    const groceries = await category(h.client, 'Groceries');
    const lines = [
      line({ type: 'transfer', accountId: cash.id, toAccountId: friend.id, amount: 200_000 }),
      line({ type: 'transfer', accountId: friend.id, toAccountId: cash.id, amount: 50_000 }),
      line({ accountId: shop.id, categoryId: groceries.id, amount: 12_000 }),
      line({ type: 'transfer', accountId: cash.id, toAccountId: shop.id, amount: 30_000 }),
    ];
    await h.client.post('/transactions/batch', { localDate: D, lines }).expect(200);
    const s = await syncAll(h.client);
    expect(s.balances[friend.id]).toBe(150_000); // they owe you
    expect(s.balances[shop.id]).toBe(-22_000); // you owe the shop
    expect(s.balances[cash.id]).toBe(1_000_000 - 200_000 + 50_000 - 30_000);
    const overview = await h.client.get(`/reports/overview?date=${D}`).expect(200);
    expect(overview.body.totals).toMatchObject({ income: 0, expense: 12_000 });
  });

  it('entries before the opening date are not counted twice', async () => {
    const cash = await createAccount(h.client, { openingBalance: 100_000, openingDate: '2026-12-02' });
    const g = await category(h.client, 'Groceries');
    await h.client.post('/transactions/batch', { localDate: '2026-12-01', lines: [line({ accountId: cash.id, categoryId: g.id, amount: 7_000 })] }).expect(200);
    await h.client.post('/transactions/batch', { localDate: D, lines: [line({ accountId: cash.id, categoryId: g.id, amount: 3_000 })] }).expect(200);
    expect((await syncAll(h.client)).balances[cash.id]).toBe(97_000);
  });

  it('edits keep a field-level history with who and when; delete and restore are logged', async () => {
    const cash = await createAccount(h.client);
    const g = await category(h.client, 'Groceries');
    const id = randomUUID();
    await h.client.post('/transactions/batch', { localDate: D, lines: [{ ...line({ accountId: cash.id, categoryId: g.id }), id, note: 'veg' }] }).expect(200);
    await h.client.patch(`/transactions/${id}`, { amount: 12_000, note: 'vegetables' }).expect(200);
    await h.client.delete(`/transactions/${id}`).expect(200);
    await h.client.post(`/transactions/${id}/restore`).expect(200);
    const hist = (await h.client.get(`/history/${id}`).expect(200)).body;
    const actions = hist.map((x: { action: string; field: string | null }) => `${x.action}:${x.field ?? ''}`);
    expect(actions).toEqual(['restore:', 'delete:', expect.stringMatching(/update:(amount|note)/), expect.stringMatching(/update:(amount|note)/), 'create:']);
    const amount = hist.find((x: { field: string }) => x.field === 'amount');
    expect(amount).toMatchObject({ oldValue: 10_000, newValue: 12_000, userName: 'Owner' });
  });

  it('undo removes a whole cart', async () => {
    const cash = await createAccount(h.client);
    const g = await category(h.client, 'Groceries');
    const r = await h.client.post('/transactions/batch', { cartId: randomUUID(), localDate: D, lines: [line({ accountId: cash.id, categoryId: g.id }), line({ accountId: cash.id, categoryId: g.id })] }).expect(200);
    await h.client.post('/transactions/delete', { ids: r.body.transactions.map((t: { id: string }) => t.id) }).expect(200);
    expect((await syncAll(h.client)).transactions).toHaveLength(0);
  });

  it('cash reconciliation records the difference as Untracked (FR-ACC-3)', async () => {
    const cash = await createAccount(h.client, { openingBalance: 345_000 });
    const r = await h.client.post(`/accounts/${cash.id}/reconcile`, { txnId: randomUUID(), counted: 300_000 }).expect(200);
    expect(r.body).toMatchObject({ expected: 345_000, counted: 300_000, difference: -45_000 });
    expect(r.body.transaction).toMatchObject({ type: 'expense', amount: 45_000, categoryId: (await category(h.client, 'Untracked')).id });
    expect((await syncAll(h.client)).balances[cash.id]).toBe(300_000);
  });

  it('merging categories moves entries and budgets, archives the merged one, and logs it', async () => {
    const cash = await createAccount(h.client);
    const a = await category(h.client, 'Clothing');
    const b = await category(h.client, 'Personal care');
    await h.client.post('/transactions/batch', { localDate: D, lines: [line({ accountId: cash.id, categoryId: a.id }), line({ accountId: cash.id, categoryId: a.id })] }).expect(200);
    await h.client.put('/budgets', { categoryId: a.id, fromMonth: '2026-12-01', limit: 100_000 }).expect(200);
    await h.client.put('/budgets', { categoryId: b.id, fromMonth: '2026-12-01', limit: 50_000 }).expect(200);
    const r = await h.client.post(`/categories/${a.id}/merge`, { intoId: b.id }).expect(200);
    expect(r.body.movedEntries).toBe(2);
    const s = await syncAll(h.client);
    expect(s.transactions.every((t: { categoryId: string }) => t.categoryId === b.id)).toBe(true);
    expect(s.categories.find((c: { id: string }) => c.id === a.id).archived).toBe(true);
    expect(s.budgets.filter((x: { categoryId: string }) => x.categoryId === b.id)[0].limit).toBe(150_000);
    const log = (await h.client.get(`/history/${a.id}`)).body;
    expect(log.some((x: { action: string }) => x.action === 'merge')).toBe(true);
    // System categories cannot be merged away.
    await h.client.post(`/categories/${(await category(h.client, 'Fees')).id}/merge`, { intoId: b.id }).expect(400);
  });

  it('changing a category’s fields creates version 2; version-1 values still validate', async () => {
    const cash = await createAccount(h.client);
    const t = await category(h.client, 'Transport');
    expect(t.fieldVersion).toBe(1);
    const r = await h.client.put(`/categories/${t.id}/fields`, {
      fields: [
        { key: 'from', label: 'From', type: 'place' }, { key: 'to', label: 'To', type: 'place' },
        { key: 'fare', label: 'Fare per person', type: 'money' }, { key: 'people', label: 'People', type: 'count' },
        { key: 'deck', label: 'Deck class', type: 'choice', options: ['Deck', 'Cabin'] },
      ],
      totalRule: { kind: 'fare_x_people', fare: 'fare', people: 'people' },
    }).expect(200);
    expect(r.body.category.fieldVersion).toBe(2);
    // An offline client still on version 1 can save.
    await h.client.post('/transactions/batch', { localDate: D, lines: [line({ accountId: cash.id, categoryId: t.id, amount: 3_000, fieldVersion: 1, fields: { fare: 3_000, people: 1 } })] }).expect(200);
    // Version 1 does not know "deck".
    await h.client.post('/transactions/batch', { localDate: D, lines: [line({ accountId: cash.id, categoryId: t.id, fieldVersion: 1, fields: { deck: 'Cabin' } })] }).expect(400);
    await h.client.post('/transactions/batch', { localDate: D, lines: [line({ accountId: cash.id, categoryId: t.id, fields: { deck: 'Cabin' } })] }).expect(200);
    // Bad schemas are refused.
    await h.client.put(`/categories/${t.id}/fields`, { fields: [{ key: 'x', label: 'X', type: 'text' }], totalRule: { kind: 'fare_x_people', fare: 'x', people: 'y' } }).expect(400);
  });

  it('items: one name per item; creating a duplicate returns the existing one', async () => {
    const t = await category(h.client, 'Transport');
    const sync = await syncAll(h.client);
    const rickshaw = sync.items.find((i: { name: string }) => i.name === 'Rickshaw');
    const r = await h.client.post('/items', { id: randomUUID(), categoryId: t.id, name: 'rickshaw' }).expect(200);
    expect(r.body.id).toBe(rickshaw.id);
    const launch = await h.client.post('/items', { id: randomUUID(), categoryId: t.id, name: 'Speedboat' }).expect(200);
    await h.client.patch(`/items/${launch.body.id}`, { name: 'Rickshaw' }).expect(409);
  });

  it('split payments: parts in several categories, account moves by the total once', async () => {
    const cash = await createAccount(h.client, { openingBalance: 1_000_000 });
    const g = await category(h.client, 'Groceries');
    const hh = await category(h.client, 'Household');
    const group = randomUUID();
    const p1 = randomUUID();
    await h.client.put(`/transactions/split/${group}`, { localDate: D, lines: [{ id: p1, type: 'expense', amount: 200_000, accountId: cash.id, categoryId: g.id }, { id: randomUUID(), type: 'expense', amount: 50_000, accountId: cash.id, categoryId: hh.id }] }).expect(200);
    let s = await syncAll(h.client);
    expect(s.balances[cash.id]).toBe(750_000);
    // Replace: one part only.
    await h.client.put(`/transactions/split/${group}`, { localDate: D, lines: [{ id: p1, type: 'expense', amount: 250_000, accountId: cash.id, categoryId: g.id }] }).expect(200);
    s = await syncAll(h.client);
    expect(s.balances[cash.id]).toBe(750_000);
    expect(s.transactions.filter((t: { splitGroupId: string }) => t.splitGroupId === group)).toHaveLength(1);
  });

  it('splitting an existing entry keeps its id and history', async () => {
    const cash = await createAccount(h.client, { openingBalance: 1_000_000 });
    const g = await category(h.client, 'Groceries');
    const hh = await category(h.client, 'Household');
    const id = randomUUID();
    await h.client.post('/transactions/batch', { localDate: D, lines: [line({ id, accountId: cash.id, categoryId: g.id, amount: 300_000 })] }).expect(200);
    const group = randomUUID();
    await h.client.put(`/transactions/split/${group}`, { localDate: D, lines: [
      { id, type: 'expense', amount: 200_000, accountId: cash.id, categoryId: g.id },
      { id: randomUUID(), type: 'expense', amount: 100_000, accountId: cash.id, categoryId: hh.id },
    ] }).expect(200);
    const s = await syncAll(h.client);
    expect(s.transactions.find((t: { id: string }) => t.id === id)).toMatchObject({ splitGroupId: group, amount: 200_000 });
    expect(s.transactions.filter((t: { splitGroupId: string }) => t.splitGroupId === group)).toHaveLength(2);
    expect(s.balances[cash.id]).toBe(700_000);
    const hist = (await h.client.get(`/history/${id}`)).body;
    expect(hist.some((x: { action: string }) => x.action === 'create')).toBe(true);
  });

  it('budgets: the limit in effect, spending against it', async () => {
    const cash = await createAccount(h.client);
    const g = await category(h.client, 'Groceries');
    await h.client.put('/budgets', { categoryId: g.id, fromMonth: '2026-11-01', limit: 1_000_000 }).expect(200);
    await h.client.put('/budgets', { categoryId: g.id, fromMonth: '2026-12-01', limit: 1_200_000 }).expect(200);
    await h.client.put('/budgets', { categoryId: g.id, fromMonth: '2026-12-01', limit: 1_100_000 }).expect(200);
    await h.client.post('/transactions/batch', { localDate: D, lines: [line({ accountId: cash.id, categoryId: g.id, amount: 900_000 })] }).expect(200);
    const o = await h.client.get(`/reports/overview?date=${D}`).expect(200);
    expect(o.body.budgets.find((b: { categoryId: string }) => b.categoryId === g.id)).toMatchObject({ spent: 900_000, limit: 1_100_000 });
  });

  it('templates: multi-entry, and recurring auto-post runs once per date', async () => {
    const bank = await createAccount(h.client, { name: 'Bank', type: 'bank', openingBalance: 0 });
    const salary = await category(h.client, 'Salary');
    const rent = await category(h.client, 'Rent');
    const today = todayLocal();
    const tpl = await h.client.post('/templates', {
      id: randomUUID(), name: 'Month start', autoPost: true,
      schedule: { freq: 'monthly', day: Number(today.slice(8, 10)), startDate: today },
      entries: [
        { type: 'income', amount: 12_000_000, accountId: bank.id, categoryId: salary.id },
        { type: 'expense', amount: 3_500_000, accountId: bank.id, categoryId: rent.id },
      ],
    }).expect(200);
    const rec = app.get(RecurringService);
    expect(await rec.postDue(today)).toBe(2);
    expect(await rec.postDue(today)).toBe(0);
    const s = await syncAll(h.client);
    expect(s.transactions.filter((t: { templateId: string }) => t.templateId === tpl.body.id)).toHaveLength(2);
    expect(s.balances[bank.id]).toBe(8_500_000);
    expect(s.templates[0].handledThrough).toBe(today);
  });

  it('skipping a due template records the skip and does not post', async () => {
    const tpl = await h.client.post('/templates', { id: randomUUID(), name: 'School fees', schedule: { freq: 'monthly', day: 5, startDate: '2026-11-01' }, entries: [{ type: 'expense', amount: 800_000, accountId: null }] }).expect(200);
    await h.client.post(`/templates/${tpl.body.id}/handled`, { through: '2026-12-05', skipped: true }).expect(200);
    const log = (await h.client.get(`/history/${tpl.body.id}`)).body;
    expect(log.some((x: { action: string }) => x.action === 'skip')).toBe(true);
    expect((await syncAll(h.client)).transactions).toHaveLength(0);
  });

  it('search finds entries by item, place and note, scoped and with totals', async () => {
    const cash = await createAccount(h.client);
    const t = await category(h.client, 'Transport');
    const sync = await syncAll(h.client);
    const rickshaw = sync.items.find((i: { name: string }) => i.name === 'Rickshaw');
    await h.client.post('/transactions/batch', { localDate: D, lines: [
      line({ accountId: cash.id, categoryId: t.id, itemId: rickshaw.id, amount: 6_000, fields: { from: 'Mirpur', to: 'Farmgate', fare: 3_000, people: 2 } }),
      line({ accountId: cash.id, categoryId: t.id, amount: 4_000, note: 'bus to office' }),
    ] }).expect(200);
    expect((await h.client.get('/transactions?q=rickshaw')).body.transactions).toHaveLength(1);
    expect((await h.client.get('/transactions?q=farmgate')).body.transactions).toHaveLength(1);
    expect((await h.client.get('/transactions?q=office')).body.transactions).toHaveLength(1);
    expect((await h.client.get('/transactions?q=transport')).body.transactions).toHaveLength(2);
    expect((await h.client.get(`/transactions?categoryIds=${t.id}&minAmount=5000`)).body.transactions).toHaveLength(1);
  });
});
