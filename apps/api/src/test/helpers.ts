/**
 * Integration test helpers: a real Nest app on the wallet_test database.
 * Run with `pnpm nx test api` (needs `docker compose up -d db`).
 */
import type { INestApplication } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import * as OTPAuth from 'otpauth';
import request from 'supertest';
import { resetConfig } from '../config';
import { encryptSecret, hashPassword } from '../common/crypto';
import { DbService } from '../db/db.service';
import * as s from '../db/schema';
import { seedHousehold } from '../household/seed';

export const PASSWORD = 'correct horse battery staple';
export const SETUP_TOKEN = 'test-setup-token';

export async function startApp(): Promise<{ app: INestApplication; db: DbService }> {
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? 'postgres://wallet:wallet@localhost:5439/wallet_test';
  process.env.NODE_ENV = 'test';
  process.env.SETUP_TOKEN = SETUP_TOKEN;
  process.env.JOBS = 'false';
  process.env.APP_URL = 'https://wallet.test';
  resetConfig();
  const { createApp } = await import('../main.app');
  const app = await createApp();
  await app.init();
  const db = app.get(DbService);
  await db.migrate();
  await truncate(db);
  return { app, db };
}

export async function truncate(db: DbService): Promise<void> {
  await db.db.execute(sql`truncate table change_log, idempotency_keys, push_subscriptions, notifications_sent, weekly_reviews, backup_runs,
    transactions, budgets, templates, items, field_schemas, categories, accounts, invites, trusted_devices, sessions, backup_codes,
    memberships, users, households restart identity cascade`);
}

export function totpCode(secret: string): string {
  return new OTPAuth.TOTP({ secret: OTPAuth.Secret.fromBase32(secret), digits: 6, period: 30 }).generate();
}

/** A supertest agent that keeps cookies and sends the client header. */
export class Client {
  readonly agent: ReturnType<typeof request.agent>;

  constructor(app: INestApplication) {
    this.agent = request.agent(app.getHttpServer());
  }

  get(path: string) {
    return this.agent.get(`/api${path}`).set('x-wallet-client', 'test');
  }

  post(path: string, body?: object) {
    return this.agent.post(`/api${path}`).set('x-wallet-client', 'test').send(body ?? {});
  }

  patch(path: string, body?: object) {
    return this.agent.patch(`/api${path}`).set('x-wallet-client', 'test').send(body ?? {});
  }

  put(path: string, body?: object) {
    return this.agent.put(`/api${path}`).set('x-wallet-client', 'test').send(body ?? {});
  }

  delete(path: string) {
    return this.agent.delete(`/api${path}`).set('x-wallet-client', 'test');
  }
}

export interface TestHousehold {
  householdId: string;
  ownerId: string;
  email: string;
  secret: string;
  client: Client;
}

/** Create the first household through the real setup flow, ending fully signed in. */
export async function setupOwner(app: INestApplication, email = 'owner@example.com'): Promise<TestHousehold & { backupCodes: string[] }> {
  const client = new Client(app);
  const r = await client.post('/auth/setup', { token: SETUP_TOKEN, householdName: 'Home', name: 'Owner', email, password: PASSWORD }).expect(200);
  expect(r.body.stage).toBe('enroll');
  const start = await client.post('/auth/totp/start').expect(200);
  const confirm = await client.post('/auth/totp/confirm', { code: totpCode(start.body.secret) }).expect(200);
  const me = await client.get('/auth/me').expect(200);
  return { householdId: me.body.household.id, ownerId: me.body.user.id, email, secret: start.body.secret, client, backupCodes: confirm.body.backupCodes };
}

/** Another household created straight in the database (setup only allows one), then signed in. */
export async function otherHousehold(app: INestApplication, db: DbService, email = 'other@example.com'): Promise<TestHousehold> {
  const householdId = randomUUID();
  const ownerId = randomUUID();
  const secret = new OTPAuth.Secret({ size: 20 }).base32;
  await db.write({ householdId, userId: ownerId }, async (tx) => {
    await tx.insert(s.users).values({ id: ownerId, email, name: 'Other', passwordHash: await hashPassword(PASSWORD), totpSecretEnc: encryptSecret(secret), totpEnrolledAt: new Date().toISOString() });
    await tx.insert(s.households).values({ id: householdId, name: 'Other home' });
    await tx.insert(s.memberships).values({ id: randomUUID(), householdId, userId: ownerId, role: 'owner' });
    await seedHousehold(tx, { householdId, userId: ownerId });
  });
  const client = await signIn(app, email, secret);
  return { householdId, ownerId, email, secret, client };
}

export async function signIn(app: INestApplication, email: string, secret: string): Promise<Client> {
  const client = new Client(app);
  const r = await client.post('/auth/login', { email, password: PASSWORD }).expect(200);
  expect(r.body.stage).toBe('totp');
  await client.post('/auth/verify', { code: totpCode(secret) }).expect(200);
  return client;
}

export async function createAccount(c: Client, o: Partial<{ name: string; type: string; openingBalance: number; openingDate: string }> = {}) {
  const r = await c.post('/accounts', { id: randomUUID(), name: o.name ?? 'Cash', type: o.type ?? 'cash', openingBalance: o.openingBalance ?? 0, openingDate: o.openingDate ?? '2026-12-01' }).expect(200);
  return r.body as { id: string; name: string };
}

export async function syncAll(c: Client) {
  return (await c.get('/sync/changes?since=0').expect(200)).body;
}

export async function category(c: Client, name: string) {
  const all = await syncAll(c);
  const cat = all.categories.find((x: { name: string }) => x.name === name);
  if (!cat) throw new Error(`No category ${name}`);
  return cat as { id: string; name: string; fieldVersion: number };
}
