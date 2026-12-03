import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import pg from 'pg';
import { config } from '../config';
import * as schema from './schema';

// int8 (bigint) columns come back as numbers. Amounts are poisha and stay far
// below 2^53, and rev/ids are well within range too.
pg.types.setTypeParser(20, (v) => {
  const n = Number(v);
  if (!Number.isSafeInteger(n)) throw new Error('bigint out of safe range');
  return n;
});
// Dates stay as 'YYYY-MM-DD' strings.
pg.types.setTypeParser(1082, (v) => v);

export type Db = NodePgDatabase<typeof schema>;
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
export type DbOrTx = Db | Tx;

export interface WriteContext {
  householdId: string;
  userId: string | null;
  requestId?: string;
}

type AfterCommit = (householdId: string) => void;

export function migrationsFolder(): string {
  const candidates = [join(__dirname, 'migrations'), join(__dirname, 'db', 'migrations'), join(process.cwd(), 'apps/api/src/db/migrations')];
  const found = candidates.find((p) => existsSync(join(p, 'meta', '_journal.json')));
  if (!found) throw new Error('Migrations folder not found');
  return found;
}

@Injectable()
export class DbService implements OnModuleDestroy {
  private readonly log = new Logger('Db');
  readonly pool: pg.Pool;
  readonly db: Db;
  private listeners: AfterCommit[] = [];

  constructor() {
    this.pool = new pg.Pool({ connectionString: process.env.DATABASE_URL ?? config().DATABASE_URL, max: 10 });
    this.pool.on('error', (e) => this.log.error(`Pool error: ${e.message}`));
    this.db = drizzle(this.pool, { schema, casing: 'snake_case' });
  }

  async onModuleDestroy(): Promise<void> {
    await this.pool.end();
  }

  async migrate(): Promise<void> {
    await migrate(this.db, { migrationsFolder: migrationsFolder() });
  }

  /** 'up-to-date' when every migration in the journal has been applied. */
  async migrationState(): Promise<'up-to-date' | 'pending' | 'unknown'> {
    try {
      const journal = JSON.parse(readFileSync(join(migrationsFolder(), 'meta', '_journal.json'), 'utf8')) as { entries: unknown[] };
      const res = await this.pool.query('select count(*)::int as n from drizzle.__drizzle_migrations');
      return res.rows[0].n >= journal.entries.length ? 'up-to-date' : 'pending';
    } catch {
      return 'unknown';
    }
  }

  onCommit(fn: AfterCommit): void {
    this.listeners.push(fn);
  }

  /**
   * Run a household write. Takes a per-household advisory lock so revs are
   * assigned in commit order (a client that synced to rev N never misses a
   * row that commits later with a lower rev), then notifies listeners after
   * commit so connected devices pull the change.
   */
  async write<T>(ctx: WriteContext, fn: (tx: Tx) => Promise<T>): Promise<T> {
    const result = await this.db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${ctx.householdId}, 0))`);
      return fn(tx);
    });
    for (const l of this.listeners) {
      try {
        l(ctx.householdId);
      } catch (e) {
        this.log.error(`after-commit listener failed: ${(e as Error).message}`);
      }
    }
    return result;
  }
}
