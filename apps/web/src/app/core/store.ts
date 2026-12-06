import { computed, inject, Injectable, signal } from '@angular/core';
import {
  EMPTY_SCHEMA, effectOn, todayLocal, type Account, type Budget, type Category, type FieldSchema, type FieldSchemaVersion,
  type FieldValues, type Household, type Item, type Member, type SyncChanges, type Template, type Transaction, type TxnType, type Why,
} from '@wallet/shared';
import { Api, ApiError, uuid } from './api';
import { LocalDb, TABLES, type Table } from './local-db';

export type OpStatus = 'pending' | 'failed';

/** A write waiting to reach the server (NFR-OFL-1). Its id doubles as the Idempotency-Key. */
export interface OutboxOp {
  id: string;
  method: 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  path: string;
  body?: unknown;
  label: string;
  createdAt: string;
  status: OpStatus;
  error?: string;
  /** What the change looks like locally until the server confirms it. */
  upserts: Transaction[];
  deletes: string[];
}

export interface LineDraft {
  id?: string;
  type: TxnType;
  amount: number;
  accountId: string;
  toAccountId?: string | null;
  categoryId?: string | null;
  itemId?: string | null;
  fields?: FieldValues;
  fieldVersion?: number;
  why?: Why | null;
  forWhom?: string | null;
  occasion?: string | null;
  note?: string | null;
  tags?: string[];
  splitGroupId?: string | null;
  templateId?: string | null;
  fee?: { id: string; amount: number } | null;
}

type SyncResponse = SyncChanges & { balances: Record<string, number> };
export type SyncState = 'idle' | 'syncing' | 'offline' | 'error';

const byOrder = <T extends { sortOrder: number; name: string }>(a: T, b: T) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name);

@Injectable({ providedIn: 'root' })
export class Store {
  private readonly api = inject(Api);
  private db: LocalDb | null = null;
  private userId: string | null = null;
  private events: EventSource | null = null;
  private pullTimer: ReturnType<typeof setTimeout> | null = null;
  private pulling: Promise<void> | null = null;
  private flushing: Promise<void> | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;

  readonly loaded = signal(false);
  readonly household = signal<Household | null>(null);
  readonly members = signal<Member[]>([]);
  readonly accountsAll = signal<Account[]>([]);
  readonly categoriesAll = signal<Category[]>([]);
  readonly fieldSchemas = signal<FieldSchemaVersion[]>([]);
  readonly itemsAll = signal<Item[]>([]);
  readonly serverTxns = signal<Map<string, Transaction>>(new Map());
  /** Older entries fetched on demand (beyond the offline window); not cached. */
  readonly olderTxns = signal<Map<string, Transaction>>(new Map());
  readonly templatesAll = signal<Template[]>([]);
  readonly budgetsAll = signal<Budget[]>([]);
  readonly serverBalances = signal<Record<string, number>>({});
  readonly outbox = signal<OutboxOp[]>([]);
  readonly rev = signal(0);
  readonly syncState = signal<SyncState>('idle');
  readonly lastSyncedAt = signal<string | null>(null);

  readonly accounts = computed(() => this.accountsAll().filter((a) => !a.archived).sort(byOrder));
  /** Where money is kept: what the account pickers offer. Loans live on their own screen (FR-ACC-5). */
  readonly moneyAccounts = computed(() => this.accounts().filter((a) => a.type !== 'loan'));
  /** Loans and dues, open or settled, not archived. */
  readonly loans = computed(() => this.accounts().filter((a) => a.type === 'loan'));
  readonly categories = computed(() => this.categoriesAll().filter((c) => !c.archived).sort(byOrder));
  readonly items = computed(() => this.itemsAll().filter((i) => !i.archived).sort((a, b) => a.name.localeCompare(b.name)));
  readonly templates = computed(() => this.templatesAll().filter((t) => !t.archived).sort((a, b) => a.name.localeCompare(b.name)));
  readonly budgets = computed(() => this.budgetsAll());
  readonly accountById = computed(() => new Map(this.accountsAll().map((a) => [a.id, a])));
  readonly categoryById = computed(() => new Map(this.categoriesAll().map((c) => [c.id, c])));
  readonly itemById = computed(() => new Map(this.itemsAll().map((i) => [i.id, i])));
  readonly memberById = computed(() => new Map(this.members().map((m) => [m.userId, m])));

  /** Server rows with queued changes applied on top, newest first. */
  readonly transactions = computed(() => {
    const map = new Map(this.olderTxns());
    for (const [id, t] of this.serverTxns()) map.set(id, t);
    for (const op of this.outbox()) {
      for (const t of op.upserts) map.set(t.id, t);
      for (const id of op.deletes) map.delete(id);
    }
    return [...map.values()].sort((a, b) => (a.localDate === b.localDate ? b.occurredAt.localeCompare(a.occurredAt) : b.localDate.localeCompare(a.localDate)));
  });

  readonly txnById = computed(() => new Map(this.transactions().map((t) => [t.id, t])));

  /** pending / failed per entry id, for the row status line (FR-TXN-5). */
  readonly txnStatus = computed(() => {
    const m = new Map<string, OpStatus>();
    for (const op of this.outbox()) for (const t of [...op.upserts.map((u) => u.id), ...op.deletes]) if (m.get(t) !== 'failed') m.set(t, op.status);
    return m;
  });

  /** Server balances (which count every entry ever) adjusted by changes not yet sent. */
  readonly balances = computed(() => {
    const out = new Map<string, number>();
    for (const a of this.accountsAll()) out.set(a.id, this.serverBalances()[a.id] ?? a.openingBalance);
    const server = this.serverTxns();
    const seen = new Map<string, Transaction | null>();
    const base = (id: string) => (seen.has(id) ? seen.get(id)! : server.get(id) ?? null);
    for (const op of this.outbox()) {
      for (const t of op.upserts) {
        const prev = base(t.id);
        for (const a of out.keys()) out.set(a, out.get(a)! + effectOn(a, t) - (prev ? effectOn(a, prev) : 0));
        seen.set(t.id, t);
      }
      for (const id of op.deletes) {
        const prev = base(id);
        if (prev) for (const a of out.keys()) out.set(a, out.get(a)! - effectOn(a, prev));
        seen.set(id, null);
      }
    }
    return out;
  });

  readonly pendingCount = computed(() => this.outbox().filter((o) => o.status === 'pending').length);
  readonly failedCount = computed(() => this.outbox().filter((o) => o.status === 'failed').length);

  // ---- lifecycle ---------------------------------------------------------

  async start(userId: string): Promise<void> {
    if (this.userId === userId && this.db) return;
    this.stop();
    this.userId = userId;
    this.db = await LocalDb.open(userId);
    const db = this.db;
    const [household, members, balances, rev, lastSyncedAt, outbox, ...rows] = await Promise.all([
      db.meta<Household>('household'), db.meta<Member[]>('members'), db.meta<Record<string, number>>('balances'), db.meta<number>('rev'),
      db.meta<string>('lastSyncedAt'), db.all<OutboxOp>('outbox'), ...TABLES.map((t) => db.all(t)),
    ]);
    this.household.set(household ?? null);
    this.members.set(members ?? []);
    this.serverBalances.set(balances ?? {});
    this.rev.set(rev ?? 0);
    this.lastSyncedAt.set(lastSyncedAt ?? null);
    this.outbox.set(outbox.sort((a, b) => a.createdAt.localeCompare(b.createdAt)).map((o) => ({ ...o, status: o.status === 'failed' ? 'failed' : 'pending' })));
    this.setTables(Object.fromEntries(TABLES.map((t, i) => [t, rows[i]])) as never, true);
    this.loaded.set(household != null);
    window.addEventListener('online', this.onOnline);
    document.addEventListener('visibilitychange', this.onVisible);
    this.connect();
    await this.pull().catch(() => undefined);
    this.loaded.set(true);
    void this.flush();
  }

  stop(): void {
    this.events?.close();
    this.events = null;
    window.removeEventListener('online', this.onOnline);
    document.removeEventListener('visibilitychange', this.onVisible);
    this.db?.close();
    this.db = null;
    this.userId = null;
    this.loaded.set(false);
  }

  /** Sign-out on a shared device: drop everything local. */
  async wipe(userId: string): Promise<void> {
    this.stop();
    await LocalDb.destroy(userId);
    this.serverTxns.set(new Map());
    this.olderTxns.set(new Map());
    this.outbox.set([]);
    this.rev.set(0);
  }

  private readonly onOnline = () => {
    void this.pull().catch(() => undefined);
    void this.flush();
  };

  private readonly onVisible = () => {
    if (document.visibilityState === 'visible') this.onOnline();
  };

  private connect(): void {
    if (typeof EventSource === 'undefined') return;
    this.events = new EventSource('/api/sync/events', { withCredentials: true });
    this.events.addEventListener('changed', () => this.schedulePull());
    this.events.addEventListener('hello', () => this.schedulePull());
    this.events.addEventListener('signed-out', () => this.api.signedOut.update((n) => n + 1));
  }

  private schedulePull(): void {
    if (this.pullTimer) clearTimeout(this.pullTimer);
    this.pullTimer = setTimeout(() => void this.pull().catch(() => undefined), 250);
  }

  // ---- sync --------------------------------------------------------------

  pull(): Promise<void> {
    if (this.pulling) return this.pulling.then(() => this.pullOnce());
    return this.pullOnce();
  }

  private pullOnce(): Promise<void> {
    const run = (async () => {
      if (!this.db) return;
      this.syncState.set('syncing');
      try {
        const since = this.rev();
        const r = await this.api.get<SyncResponse>(`/sync/changes?since=${since}`);
        if (!this.db) return;
        const now = new Date().toISOString();
        const meta: Record<string, unknown> = { rev: r.rev, balances: r.balances, members: r.members, lastSyncedAt: now };
        if (r.household) meta['household'] = r.household;
        await this.db.apply(r as never, r.full, meta);
        if (r.household) this.household.set(r.household);
        this.members.set(r.members);
        this.serverBalances.set(r.balances);
        this.setTables(r as never, r.full);
        this.rev.set(r.rev);
        this.lastSyncedAt.set(now);
        this.syncState.set('idle');
      } catch (e) {
        this.syncState.set(e instanceof ApiError && e.offline ? 'offline' : 'error');
        throw e;
      }
    })();
    this.pulling = run.finally(() => (this.pulling = null));
    return this.pulling;
  }

  private setTables(r: Partial<Record<Table, { id: string; deletedAt: string | null }[]>>, replace: boolean): void {
    const merge = <T extends { id: string; deletedAt: string | null }>(cur: T[], rows: T[] | undefined): T[] => {
      if (replace) return (rows ?? []).filter((x) => !x.deletedAt);
      if (!rows?.length) return cur;
      const m = new Map(cur.map((x) => [x.id, x]));
      for (const x of rows) {
        if (x.deletedAt) m.delete(x.id);
        else m.set(x.id, x);
      }
      return [...m.values()];
    };
    this.accountsAll.update((c) => merge(c, r.accounts as Account[]));
    this.categoriesAll.update((c) => merge(c, r.categories as Category[]));
    this.fieldSchemas.update((c) => merge(c, r.fieldSchemas as FieldSchemaVersion[]));
    this.itemsAll.update((c) => merge(c, r.items as Item[]));
    this.templatesAll.update((c) => merge(c, r.templates as Template[]));
    this.budgetsAll.update((c) => merge(c, r.budgets as Budget[]));
    const txns = r.transactions as Transaction[] | undefined;
    if (replace || txns?.length) {
      this.serverTxns.update((cur) => {
        const m = replace ? new Map<string, Transaction>() : new Map(cur);
        for (const t of txns ?? []) {
          if (t.deletedAt) m.delete(t.id);
          else m.set(t.id, t);
        }
        return m;
      });
      if (txns?.length) this.olderTxns.update((cur) => {
        const m = new Map(cur);
        for (const t of txns) m.delete(t.id);
        return m;
      });
    }
  }

  // ---- outbox ------------------------------------------------------------

  private async enqueue(op: Omit<OutboxOp, 'id' | 'createdAt' | 'status'>): Promise<OutboxOp> {
    const full: OutboxOp = { ...op, id: uuid(), createdAt: new Date().toISOString(), status: 'pending' };
    this.outbox.update((o) => [...o, full]);
    await this.db?.putOutbox(full);
    void this.flush();
    return full;
  }

  flush(): Promise<void> {
    if (this.flushing) return this.flushing;
    this.flushing = (async () => {
      for (;;) {
        const op = this.outbox().find((o) => o.status === 'pending');
        if (!op || !this.db) return;
        try {
          await this.api.request(op.method, op.path, op.body, { idempotencyKey: op.id });
        } catch (e) {
          if (e instanceof ApiError && (e.offline || e.status >= 500 || e.status === 401 || e.status === 426)) {
            // Try again later; the queue keeps its order.
            this.syncState.set('offline');
            if (this.retryTimer) clearTimeout(this.retryTimer);
            this.retryTimer = setTimeout(() => void this.flush(), 15_000);
            return;
          }
          const failed: OutboxOp = { ...op, status: 'failed', error: e instanceof ApiError ? e.message : 'Could not save' };
          this.outbox.update((o) => o.map((x) => (x.id === op.id ? failed : x)));
          await this.db.putOutbox(failed);
          continue;
        }
        // Pull first so the confirmed rows replace the optimistic ones without a flicker.
        await this.pull().catch(() => undefined);
        this.outbox.update((o) => o.filter((x) => x.id !== op.id));
        await this.db?.deleteOutbox(op.id);
      }
    })().finally(() => (this.flushing = null));
    return this.flushing;
  }

  async retry(opId: string): Promise<void> {
    const op = this.outbox().find((o) => o.id === opId);
    if (!op) return;
    const again: OutboxOp = { ...op, status: 'pending', error: undefined };
    this.outbox.update((o) => o.map((x) => (x.id === opId ? again : x)));
    await this.db?.putOutbox(again);
    void this.flush();
  }

  async discard(opId: string): Promise<void> {
    this.outbox.update((o) => o.filter((x) => x.id !== opId));
    await this.db?.deleteOutbox(opId);
  }

  opFor(txnId: string): OutboxOp | undefined {
    return this.outbox().find((o) => o.upserts.some((u) => u.id === txnId) || o.deletes.includes(txnId));
  }

  // ---- entries (work offline) --------------------------------------------

  private draftRow(l: LineDraft & { id: string }, localDate: string, cartId: string | null, now: string): Transaction {
    const userId = this.userId ?? '';
    return {
      id: l.id, rev: 0, createdAt: now, updatedAt: now, updatedBy: userId, deletedAt: null,
      type: l.type, amount: l.amount, occurredAt: now, localDate, accountId: l.accountId,
      toAccountId: l.type === 'transfer' ? l.toAccountId ?? null : null, categoryId: l.type === 'transfer' ? null : l.categoryId ?? null,
      itemId: l.itemId ?? null, fields: l.fields ?? {}, fieldVersion: l.fieldVersion ?? 0, why: l.why ?? null, forWhom: l.forWhom ?? null,
      occasion: l.occasion ?? null, note: l.note ?? null, tags: l.tags ?? [], cartId, splitGroupId: l.splitGroupId ?? null,
      feeForId: null, templateId: l.templateId ?? null, createdBy: userId,
    };
  }

  /** Save a cart: several entries at once, one Undo (FR-TXN-1, D32). */
  async saveCart(lines: LineDraft[], localDate = todayLocal(), label?: string): Promise<{ cartId: string; ids: string[] }> {
    const cartId = uuid();
    const now = new Date().toISOString();
    const withIds = lines.map((l) => ({ ...l, id: l.id ?? uuid(), fee: l.fee ? { ...l.fee, id: l.fee.id ?? uuid() } : null }));
    const upserts: Transaction[] = [];
    for (const l of withIds) {
      const row = this.draftRow(l, localDate, cartId, now);
      upserts.push(row);
      if (l.type === 'transfer' && l.fee && l.fee.amount > 0) {
        const fees = this.categoriesAll().find((c) => c.system === 'fees');
        upserts.push({ ...row, id: l.fee.id, type: 'expense', amount: l.fee.amount, toAccountId: null, categoryId: fees?.id ?? null, fields: {}, fieldVersion: 0, note: 'Transfer fee', feeForId: row.id });
      }
    }
    const body = { cartId, localDate, occurredAt: now, lines: withIds.map(({ fee, ...l }) => ({ ...l, ...(l.type === 'transfer' ? { fee } : {}) })) };
    await this.enqueue({ method: 'POST', path: '/transactions/batch', body, label: label ?? (lines.length === 1 ? 'Save entry' : `Save ${lines.length} entries`), upserts, deletes: [] });
    return { cartId, ids: upserts.map((u) => u.id) };
  }

  async updateTxn(id: string, patch: Partial<LineDraft> & { localDate?: string }): Promise<void> {
    const cur = this.txnById().get(id);
    if (!cur) return;
    const next: Transaction = { ...cur, ...(patch as Partial<Transaction>), updatedAt: new Date().toISOString() };
    if (patch.categoryId !== undefined && patch.categoryId !== cur.categoryId && patch.fields === undefined) next.fields = {};
    await this.enqueue({ method: 'PATCH', path: `/transactions/${id}`, body: patch, label: 'Edit entry', upserts: [next], deletes: [] });
  }

  async deleteTxns(ids: string[]): Promise<void> {
    const fees = this.transactions().filter((t) => t.feeForId && ids.includes(t.feeForId)).map((t) => t.id);
    const all = [...new Set([...ids, ...fees])];
    // Entries never sent: just drop them from the queue.
    const unsent = this.outbox().filter((o) => o.status !== 'failed' && o.method === 'POST' && o.path === '/transactions/batch' && o.upserts.every((u) => all.includes(u.id)));
    if (unsent.length && unsent.flatMap((o) => o.upserts.map((u) => u.id)).length === all.length && !this.flushing) {
      for (const o of unsent) await this.discard(o.id);
      return;
    }
    await this.enqueue({ method: 'POST', path: '/transactions/delete', body: { ids }, label: ids.length === 1 ? 'Delete entry' : `Delete ${ids.length} entries`, upserts: [], deletes: all });
  }

  async restoreTxn(row: Transaction): Promise<void> {
    await this.enqueue({ method: 'POST', path: `/transactions/${row.id}/restore`, label: 'Restore entry', upserts: [{ ...row, deletedAt: null }], deletes: [] });
  }

  async replaceSplit(groupId: string, localDate: string, lines: LineDraft[]): Promise<void> {
    const now = new Date().toISOString();
    const withIds = lines.map((l) => ({ ...l, id: l.id ?? uuid(), splitGroupId: groupId }));
    const old = this.transactions().filter((t) => t.splitGroupId === groupId).map((t) => t.id);
    const keep = new Set(withIds.map((l) => l.id));
    await this.enqueue({
      method: 'PUT', path: `/transactions/split/${groupId}`, body: { localDate, lines: withIds.map(({ fee: _f, ...l }) => l) }, label: 'Save split',
      upserts: withIds.map((l) => this.draftRow(l, localDate, null, now)), deletes: old.filter((id) => !keep.has(id)),
    });
  }

  /** Entries older than the offline window, fetched when online (FR-TXN-6). */
  async fetchRange(params: Record<string, string>): Promise<Transaction[]> {
    const q = new URLSearchParams(params).toString();
    const r = await this.api.get<{ transactions: Transaction[] }>(`/transactions?${q}`);
    const server = this.serverTxns();
    const fresh = r.transactions.filter((t) => !server.has(t.id));
    if (fresh.length) this.olderTxns.update((m) => {
      const n = new Map(m);
      for (const t of fresh) n.set(t.id, t);
      return n;
    });
    return r.transactions;
  }

  // ---- settings (online) -------------------------------------------------

  /** Settings changes go straight to the server, then the device catches up. */
  async mutate<T>(fn: (api: Api) => Promise<T>): Promise<T> {
    const r = await fn(this.api);
    await this.pull().catch(() => undefined);
    return r;
  }

  // ---- lookups -----------------------------------------------------------

  schemaFor(categoryId: string | null | undefined, version?: number): FieldSchema {
    if (!categoryId) return EMPTY_SCHEMA;
    const cat = this.categoryById().get(categoryId);
    const v = version ?? cat?.fieldVersion ?? 0;
    if (!v) return EMPTY_SCHEMA;
    const s = this.fieldSchemas().find((x) => x.categoryId === categoryId && x.version === v);
    return s ? { version: s.version, fields: s.fields, totalRule: s.totalRule } : EMPTY_SCHEMA;
  }

  categoryPath(id: string | null | undefined): string {
    if (!id) return 'Transfer';
    const c = this.categoryById().get(id);
    if (!c) return 'Category';
    const p = c.parentId ? this.categoryById().get(c.parentId) : null;
    return p ? `${p.name} › ${c.name}` : c.name;
  }

  /** The top-level group of a category (for icons and group totals). */
  rootOf(id: string | null | undefined): Category | null {
    let c = id ? this.categoryById().get(id) ?? null : null;
    while (c?.parentId) c = this.categoryById().get(c.parentId) ?? null;
    return c;
  }

  memberName(userId: string | null | undefined): string {
    return (userId && this.memberById().get(userId)?.name) || 'Someone';
  }
}
