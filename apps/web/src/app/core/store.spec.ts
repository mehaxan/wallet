import { TestBed } from '@angular/core/testing';
import type { Account, Transaction } from '@wallet/shared';
import { Store, type OutboxOp } from './store';

const acct = (id: string, openingBalance = 0): Account => ({
  id, name: id, type: 'cash', openingBalance, openingDate: '2026-12-01', archived: false, sortOrder: 0,
  rev: 1, createdAt: '', updatedAt: '', updatedBy: null, deletedAt: null,
});

const txn = (o: Partial<Transaction>): Transaction => ({
  id: 't', rev: 1, createdAt: '', updatedAt: '', updatedBy: null, deletedAt: null, type: 'expense', amount: 1000,
  occurredAt: '2026-12-03T04:00:00.000Z', localDate: '2026-12-03', accountId: 'cash', toAccountId: null, categoryId: 'c',
  itemId: null, fields: {}, fieldVersion: 0, why: null, forWhom: null, occasion: null, note: null, tags: [], cartId: null,
  splitGroupId: null, feeForId: null, templateId: null, createdBy: 'u', ...o,
});

const op = (o: Partial<OutboxOp>): OutboxOp => ({ id: crypto.randomUUID(), method: 'POST', path: '/x', label: 'x', createdAt: new Date().toISOString(), status: 'pending', upserts: [], deletes: [], ...o });

describe('Store (offline view)', () => {
  let store: Store;

  beforeEach(() => {
    store = TestBed.inject(Store);
    store.accountsAll.set([acct('cash', 50_000), acct('bank', 0)]);
    store.serverBalances.set({ cash: 40_000, bank: 100_000 });
    store.serverTxns.set(new Map([['s1', txn({ id: 's1', amount: 10_000 })]]));
  });

  it('starts from the server balances', () => {
    expect(store.balances().get('cash')).toBe(40_000);
  });

  it('applies queued entries on top, without double counting once the server has them', () => {
    store.outbox.set([op({ upserts: [txn({ id: 'n1', amount: 2_500 })] })]);
    expect(store.balances().get('cash')).toBe(37_500);
    expect(store.txnStatus().get('n1')).toBe('pending');
    // The server has the row now (pulled before the op is dropped): no change.
    store.serverTxns.update((m) => new Map(m).set('n1', txn({ id: 'n1', amount: 2_500 })));
    store.serverBalances.set({ cash: 37_500, bank: 100_000 });
    expect(store.balances().get('cash')).toBe(37_500);
  });

  it('edits count the difference, deletes give the money back', () => {
    store.outbox.set([op({ method: 'PATCH', upserts: [txn({ id: 's1', amount: 12_000 })] })]);
    expect(store.balances().get('cash')).toBe(38_000);
    store.outbox.set([op({ deletes: ['s1'] })]);
    expect(store.balances().get('cash')).toBe(50_000);
    expect(store.transactions().map((t) => t.id)).toEqual([]);
  });

  it('transfers move between accounts', () => {
    store.outbox.set([op({ upserts: [txn({ id: 'tr', type: 'transfer', amount: 30_000, accountId: 'bank', toAccountId: 'cash', categoryId: null })] })]);
    expect(store.balances().get('bank')).toBe(70_000);
    expect(store.balances().get('cash')).toBe(70_000);
  });

  it('failed ops mark their rows as failed', () => {
    store.outbox.set([op({ status: 'failed', upserts: [txn({ id: 'f1' })] })]);
    expect(store.txnStatus().get('f1')).toBe('failed');
  });

  it('lists newest first and merges older fetched entries', () => {
    store.olderTxns.set(new Map([['o1', txn({ id: 'o1', localDate: '2026-06-01' })]]));
    store.outbox.set([op({ upserts: [txn({ id: 'n2', localDate: '2026-12-04' })] })]);
    expect(store.transactions().map((t) => t.id)).toEqual(['n2', 's1', 'o1']);
  });
});
