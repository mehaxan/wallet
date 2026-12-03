import type { INestApplication } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { authLimiter } from '../auth/rate-limit';
import { DbService } from '../db/db.service';
import { users } from '../db/schema';
import { Client, PASSWORD, SETUP_TOKEN, setupOwner, signIn, startApp, totpCode, truncate } from './helpers';

describe('auth (FR-SEC-1, FR-SEC-4 to 6, FR-HHD-1)', () => {
  let app: INestApplication;
  let db: DbService;
  const logs: string[] = [];
  const origLog = process.stdout.write.bind(process.stdout);

  beforeAll(async () => {
    ({ app, db } = await startApp());
    process.stdout.write = ((chunk: string, ...rest: never[]) => {
      logs.push(String(chunk));
      return origLog(chunk, ...rest);
    }) as typeof process.stdout.write;
  });
  afterAll(async () => {
    process.stdout.write = origLog;
    await app.close();
  });
  beforeEach(async () => {
    await truncate(db);
    authLimiter['hits'].clear();
  });

  it('creates the first Owner only with the setup token, then closes setup for good', async () => {
    const c = new Client(app);
    expect((await c.get('/auth/setup')).body.open).toBe(true);
    await c.post('/auth/setup', { token: 'wrong', householdName: 'Home', name: 'Owner', email: 'o@example.com', password: PASSWORD }).expect(403);
    const owner = await setupOwner(app);
    expect(owner.backupCodes).toHaveLength(10);
    expect((await new Client(app).get('/auth/setup')).body.open).toBe(false);
    await new Client(app).post('/auth/setup', { token: SETUP_TOKEN, householdName: 'X', name: 'X', email: 'x@example.com', password: PASSWORD }).expect(404);
    // The household was seeded with default categories.
    const sync = await owner.client.get('/sync/changes?since=0').expect(200);
    expect(sync.body.categories.map((x: { name: string }) => x.name)).toEqual(expect.arrayContaining(['Groceries', 'Transport', 'Untracked', 'Fees']));
  });

  it('requires the second factor: password alone gives no access', async () => {
    const owner = await setupOwner(app);
    const c = new Client(app);
    expect((await c.post('/auth/login', { email: owner.email, password: PASSWORD }).expect(200)).body.stage).toBe('totp');
    await c.get('/sync/changes').expect(401);
    // A password-stage session must not be able to replace the authenticator.
    await c.post('/auth/totp/start').expect(403);
    await c.post('/auth/verify', { code: '000000' }).expect(401);
    await c.post('/auth/verify', { code: totpCode(owner.secret) }).expect(200);
    await c.get('/sync/changes').expect(200);
  });

  it('backup codes work once each', async () => {
    const owner = await setupOwner(app);
    const c = new Client(app);
    await c.post('/auth/login', { email: owner.email, password: PASSWORD }).expect(200);
    await c.post('/auth/verify', { backupCode: owner.backupCodes[0].toUpperCase() }).expect(200);
    const d = new Client(app);
    await d.post('/auth/login', { email: owner.email, password: PASSWORD }).expect(200);
    await d.post('/auth/verify', { backupCode: owner.backupCodes[0] }).expect(401);
    const sec = await c.get('/auth/security').expect(200);
    expect(sec.body.backupCodesLeft).toBe(9);
  });

  it('locks the account after 10 wrong passwords, and the lock expires', async () => {
    const owner = await setupOwner(app);
    const c = new Client(app);
    for (let i = 0; i < 10; i++) await c.post('/auth/login', { email: owner.email, password: 'wrong password!!' }).expect(401);
    const locked = await c.post('/auth/login', { email: owner.email, password: PASSWORD }).expect(423);
    expect(locked.body.error.code).toBe('locked');
    await db.db.update(users).set({ lockedUntil: new Date(Date.now() - 1000).toISOString() }).where(eq(users.id, owner.ownerId));
    await c.post('/auth/login', { email: owner.email, password: PASSWORD }).expect(200);
  });

  it('rate-limits sign-in per IP', async () => {
    const c = new Client(app);
    for (let i = 0; i < 20; i++) await c.post('/auth/login', { email: 'nobody@example.com', password: 'x' }).expect(401);
    await c.post('/auth/login', { email: 'nobody@example.com', password: 'x' }).expect(429);
  });

  it('never writes passwords, codes or secrets to the logs', async () => {
    const owner = await setupOwner(app);
    await new Client(app).post('/auth/login', { email: owner.email, password: 'a wrong password' });
    const all = logs.join('');
    expect(all).not.toContain(PASSWORD);
    expect(all).not.toContain('a wrong password');
    expect(all).not.toContain(owner.secret);
    expect(all).not.toContain(owner.backupCodes[1]);
  });

  it('refuses state-changing requests without the client header (CSRF)', async () => {
    const owner = await setupOwner(app);
    await owner.client.agent.post('/api/accounts').send({}).expect(403);
  });

  it('asks old clients to reload (FR-VER-5)', async () => {
    process.env.MIN_CLIENT_VERSION = '1.2.0';
    const { resetConfig } = await import('../config');
    resetConfig();
    try {
      await new Client(app).get('/auth/me').set('x-app-version', '1.1.9').expect(426);
      await new Client(app).get('/auth/me').set('x-app-version', '1.2.0').expect(200);
    } finally {
      process.env.MIN_CLIENT_VERSION = '0.0.0';
      resetConfig();
    }
  });

  it('invites the Member by a one-time link; used and revoked links stop working', async () => {
    const owner = await setupOwner(app);
    const inv = await owner.client.post('/household/invites').expect(201);
    expect(inv.body.url).toMatch(/^https:\/\/wallet\.test\/join\//);
    const token = inv.body.url.split('/join/')[1];
    const info = await new Client(app).get(`/join/${token}`).expect(200);
    expect(info.body).toMatchObject({ valid: true, kind: 'invite', householdName: 'Home', role: 'member' });

    const m = new Client(app);
    await m.post(`/join/${token}`, { name: 'Member', email: 'member@example.com', password: PASSWORD }).expect(200);
    const start = await m.post('/auth/totp/start').expect(200);
    await m.post('/auth/totp/confirm', { code: totpCode(start.body.secret) }).expect(200);
    const me = await m.get('/auth/me').expect(200);
    expect(me.body.household).toMatchObject({ id: owner.householdId, role: 'member' });

    // Used link
    expect((await new Client(app).get(`/join/${token}`)).body.valid).toBe(false);
    await new Client(app).post(`/join/${token}`, { name: 'X', email: 'x@example.com', password: PASSWORD }).expect(410);
    // Revoked link
    const inv2 = await owner.client.post('/household/invites').expect(201);
    await owner.client.delete(`/household/invites/${inv2.body.invite.id}`).expect(200);
    await new Client(app).post(`/join/${inv2.body.url.split('/join/')[1]}`, { name: 'Y', email: 'y@example.com', password: PASSWORD }).expect(410);
    // Members cannot invite
    await m.post('/household/invites').expect(403);
  });

  it('the Owner resets the Member: all their sessions end and they set up again', async () => {
    const owner = await setupOwner(app);
    const inv = await owner.client.post('/household/invites').expect(201);
    const m = new Client(app);
    await m.post(`/join/${inv.body.url.split('/join/')[1]}`, { name: 'Member', email: 'member@example.com', password: PASSWORD }).expect(200);
    const start = await m.post('/auth/totp/start').expect(200);
    await m.post('/auth/totp/confirm', { code: totpCode(start.body.secret) }).expect(200);
    const memberId = (await m.get('/auth/me')).body.user.id;

    const reset = await owner.client.post(`/household/members/${memberId}/reset`).expect(201);
    await m.get('/sync/changes').expect(401);
    const fresh = new Client(app);
    await fresh.post(`/join/${reset.body.url.split('/join/')[1]}`, { password: 'a brand new password' }).expect(200);
    const s2 = await fresh.post('/auth/totp/start').expect(200);
    await fresh.post('/auth/totp/confirm', { code: totpCode(s2.body.secret) }).expect(200);
    await fresh.get('/sync/changes').expect(200);
    // The old authenticator no longer works.
    const again = new Client(app);
    await again.post('/auth/login', { email: 'member@example.com', password: 'a brand new password' }).expect(200);
    await again.post('/auth/verify', { code: totpCode(start.body.secret) }).expect(401);
  });

  it('the Owner recovery command prints a working one-time link', async () => {
    const owner = await setupOwner(app);
    const { AuthService } = await import('../auth/auth.service');
    const url = await app.get(AuthService).resetOwnerLink(owner.email);
    await owner.client.get('/sync/changes').expect(401);
    const c = new Client(app);
    await c.post(`/join/${url.split('/join/')[1]}`, { password: 'owner new password' }).expect(200);
    const s2 = await c.post('/auth/totp/start').expect(200);
    await c.post('/auth/totp/confirm', { code: totpCode(s2.body.secret) }).expect(200);
    expect((await c.get('/auth/me')).body.household.role).toBe('owner');
  });

  it('signs out other sessions remotely (FR-SEC-2)', async () => {
    const owner = await setupOwner(app);
    const laptop = await signIn(app, owner.email, owner.secret);
    const sec = await owner.client.get('/auth/security').expect(200);
    expect(sec.body.sessions).toHaveLength(2);
    const other = sec.body.sessions.find((x: { current: boolean }) => !x.current);
    await owner.client.delete(`/auth/sessions/${other.id}`).expect(200);
    await laptop.get('/sync/changes').expect(401);
    await owner.client.get('/sync/changes').expect(200);
  });

  it('trusted devices skip the code for 30 days, on that device only', async () => {
    const owner = await setupOwner(app);
    const phone = new Client(app);
    await phone.post('/auth/login', { email: owner.email, password: PASSWORD }).expect(200);
    await phone.post('/auth/verify', { code: totpCode(owner.secret), trustDevice: true }).expect(200);
    await phone.post('/auth/logout').expect(200);
    expect((await phone.post('/auth/login', { email: owner.email, password: PASSWORD }).expect(200)).body.stage).toBe('done');
    expect((await new Client(app).post('/auth/login', { email: owner.email, password: PASSWORD }).expect(200)).body.stage).toBe('totp');
  });

  it('changing the password signs out other sessions', async () => {
    const owner = await setupOwner(app);
    const laptop = await signIn(app, owner.email, owner.secret);
    await owner.client.post('/auth/password', { current: PASSWORD, next: 'short' }).expect(400);
    await owner.client.post('/auth/password', { current: PASSWORD, next: 'a much better passphrase' }).expect(200);
    await laptop.get('/sync/changes').expect(401);
    await owner.client.get('/sync/changes').expect(200);
  });
});
