import { deleteDB, openDB, type IDBPDatabase } from 'idb';

/**
 * The device cache (NFR-OFL-2): everything the last sync returned, plus the
 * queue of writes not yet sent. One database per signed-in user so a shared
 * device never mixes households, and signing out deletes it.
 */
export const TABLES = ['accounts', 'categories', 'fieldSchemas', 'items', 'transactions', 'templates', 'budgets'] as const;
export type Table = (typeof TABLES)[number];

const VERSION = 1;

export class LocalDb {
  private constructor(private readonly db: IDBPDatabase, readonly name: string) {}

  static async open(userId: string): Promise<LocalDb> {
    const name = `wallet-${userId}`;
    const db = await openDB(name, VERSION, {
      upgrade(d) {
        for (const t of TABLES) if (!d.objectStoreNames.contains(t)) d.createObjectStore(t, { keyPath: 'id' });
        if (!d.objectStoreNames.contains('meta')) d.createObjectStore('meta');
        if (!d.objectStoreNames.contains('outbox')) d.createObjectStore('outbox', { keyPath: 'id' });
      },
    });
    return new LocalDb(db, name);
  }

  static async destroy(userId: string): Promise<void> {
    await deleteDB(`wallet-${userId}`);
  }

  all<T>(store: Table | 'outbox'): Promise<T[]> {
    return this.db.getAll(store) as Promise<T[]>;
  }

  async meta<T>(key: string): Promise<T | undefined> {
    return (await this.db.get('meta', key)) as T | undefined;
  }

  async setMeta(key: string, value: unknown): Promise<void> {
    await this.db.put('meta', value, key);
  }

  /** Apply one sync response in a single transaction. */
  async apply(changes: Partial<Record<Table, { id: string; deletedAt: string | null }[]>>, replace: boolean, meta: Record<string, unknown>): Promise<void> {
    const tx = this.db.transaction([...TABLES, 'meta'], 'readwrite');
    for (const t of TABLES) {
      const store = tx.objectStore(t);
      if (replace) await store.clear();
      for (const row of changes[t] ?? []) {
        if (row.deletedAt) await store.delete(row.id);
        else await store.put(row);
      }
    }
    for (const [k, v] of Object.entries(meta)) await tx.objectStore('meta').put(v, k);
    await tx.done;
  }

  async putOutbox(op: { id: string }): Promise<void> {
    await this.db.put('outbox', op);
  }

  async deleteOutbox(id: string): Promise<void> {
    await this.db.delete('outbox', id);
  }

  close(): void {
    this.db.close();
  }
}
