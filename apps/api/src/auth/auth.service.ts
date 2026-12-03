import { Injectable } from '@nestjs/common';
import { and, eq, gt, isNull, sql } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import * as OTPAuth from 'otpauth';
import QRCode from 'qrcode';
import type { Request, Response } from 'express';
import type { InviteInfo, Me, Role } from '@wallet/shared';
import { config } from '../config';
import { AuditService } from '../common/audit.service';
import {
  decryptSecret, encryptSecret, hashPassword, newBackupCodes, newToken, normalizeBackupCode, safeEqual, sha256,
  verifyPassword,
} from '../common/crypto';
import { ApiError, badRequest, conflict, notFound, unauthorized, type AuthContext } from '../common/http';
import { DbService, type Tx } from '../db/db.service';
import { backupCodes, households, invites, memberships, users } from '../db/schema';
import { seedHousehold } from '../household/seed';
import { ACCOUNT_LOCK_AFTER, ACCOUNT_LOCK_MINUTES } from './rate-limit';
import { SessionsService } from './sessions.service';

const INVITE_HOURS = 72;
const RESET_HOURS = 24;
// A valid argon2id hash of a random string, verified when the email is
// unknown so response time does not reveal which emails exist.
let dummyHash: Promise<string> | null = null;

function totpFor(email: string, secretBase32: string): OTPAuth.TOTP {
  return new OTPAuth.TOTP({ issuer: 'Wallet', label: email, algorithm: 'SHA1', digits: 6, period: 30, secret: OTPAuth.Secret.fromBase32(secretBase32) });
}

export type LoginStage = 'enroll' | 'totp' | 'done';

@Injectable()
export class AuthService {
  constructor(private readonly dbs: DbService, private readonly sessions: SessionsService, private readonly audit: AuditService) {}

  private get db() {
    return this.dbs.db;
  }

  // ---- first owner (FR-SEC-4) -------------------------------------------

  async setupOpen(): Promise<boolean> {
    if (!config().SETUP_TOKEN) return false;
    const rows = await this.db.select({ n: sql<number>`count(*)::int` }).from(households);
    return rows[0].n === 0;
  }

  async setup(req: Request, res: Response, body: { token: string; householdName: string; name: string; email: string; password: string }): Promise<LoginStage> {
    const expected = config().SETUP_TOKEN;
    if (!expected || !(await this.setupOpen())) throw notFound();
    if (!safeEqual(sha256(body.token), sha256(expected))) throw new ApiError(403, 'bad_token', 'That setup token is not right');
    const userId = randomUUID();
    const householdId = randomUUID();
    const passwordHash = await hashPassword(body.password);
    await this.dbs.write({ householdId, userId }, async (tx) => {
      // Re-check inside the lock-free path: a unique race is prevented by the count check below.
      const n = await tx.select({ n: sql<number>`count(*)::int` }).from(households);
      if (n[0].n > 0) throw notFound();
      await tx.insert(users).values({ id: userId, email: body.email.trim(), name: body.name.trim(), passwordHash });
      await tx.insert(households).values({ id: householdId, name: body.householdName.trim(), updatedBy: userId });
      await tx.insert(memberships).values({ id: randomUUID(), householdId, userId, role: 'owner', updatedBy: userId });
      await seedHousehold(tx, { householdId, userId }, this.audit);
    });
    await this.sessions.start(res, req, userId, 'password');
    return 'enroll';
  }

  // ---- sign-in (FR-SEC-1, FR-SEC-6) ----------------------------------------

  async login(req: Request, res: Response, email: string, password: string): Promise<LoginStage> {
    const rows = await this.db.select().from(users).where(sql`lower(${users.email}) = lower(${email.trim()})`).limit(1);
    const user = rows[0];
    if (!user) {
      dummyHash ??= hashPassword(newToken());
      await verifyPassword(await dummyHash, password);
      throw unauthorized('Email or password is not right');
    }
    this.assertNotLocked(user.lockedUntil);
    if (!(await verifyPassword(user.passwordHash, password))) {
      await this.recordFailure(user.id, user.failedLogins);
      throw unauthorized('Email or password is not right');
    }
    await this.db.update(users).set({ failedLogins: 0, lockedUntil: null }).where(eq(users.id, user.id));
    if (!user.totpEnrolledAt) {
      await this.sessions.start(res, req, user.id, 'password');
      return 'enroll';
    }
    if (await this.sessions.isTrusted(req, user.id)) {
      await this.sessions.start(res, req, user.id, 'full');
      return 'done';
    }
    await this.sessions.start(res, req, user.id, 'password');
    return 'totp';
  }

  private assertNotLocked(lockedUntil: string | null): void {
    if (lockedUntil && Date.parse(lockedUntil) > Date.now()) {
      const minutes = Math.ceil((Date.parse(lockedUntil) - Date.now()) / 60_000);
      throw new ApiError(423, 'locked', `Too many wrong attempts. Try again in ${minutes} minute${minutes === 1 ? '' : 's'}.`, { lockedUntil });
    }
  }

  private async recordFailure(userId: string, current: number): Promise<void> {
    const next = current + 1;
    if (next >= ACCOUNT_LOCK_AFTER) {
      await this.db.update(users).set({ failedLogins: 0, lockedUntil: new Date(Date.now() + ACCOUNT_LOCK_MINUTES * 60_000).toISOString() }).where(eq(users.id, userId));
    } else {
      await this.db.update(users).set({ failedLogins: next }).where(eq(users.id, userId));
    }
  }

  private async user(userId: string) {
    const rows = await this.db.select().from(users).where(eq(users.id, userId)).limit(1);
    if (!rows[0]) throw unauthorized();
    return rows[0];
  }

  /** Second step: authenticator code or a backup code. */
  async verify(res: Response, auth: AuthContext, body: { code?: string; backupCode?: string; trustDevice?: boolean }): Promise<void> {
    const user = await this.user(auth.userId);
    this.assertNotLocked(user.lockedUntil);
    if (!user.totpSecretEnc) throw badRequest('Set up your authenticator first');
    let ok = false;
    if (body.backupCode) {
      ok = await this.useBackupCode(user.id, body.backupCode);
    } else if (body.code) {
      ok = totpFor(user.email, decryptSecret(user.totpSecretEnc)).validate({ token: body.code.replace(/\s/g, ''), window: 1 }) !== null;
    }
    if (!ok) {
      await this.recordFailure(user.id, user.failedLogins);
      throw new ApiError(401, 'bad_code', body.backupCode ? 'That backup code is not right or was already used' : 'That code is not right. Check the time on your phone and try again.');
    }
    await this.db.update(users).set({ failedLogins: 0 }).where(eq(users.id, user.id));
    await this.sessions.upgrade(auth.sessionId);
    if (body.trustDevice) await this.sessions.trustDevice(res, user.id);
  }

  private async useBackupCode(userId: string, code: string): Promise<boolean> {
    const h = sha256(normalizeBackupCode(code));
    const rows = await this.db.update(backupCodes).set({ usedAt: new Date().toISOString() })
      .where(and(eq(backupCodes.userId, userId), eq(backupCodes.codeHash, h), isNull(backupCodes.usedAt)))
      .returning({ id: backupCodes.id });
    return rows.length > 0;
  }

  /** Check a password or authenticator code to unlock the app after auto-lock (FR-SEC-2). */
  async unlock(auth: AuthContext, body: { code?: string; password?: string }): Promise<void> {
    const user = await this.user(auth.userId);
    this.assertNotLocked(user.lockedUntil);
    let ok = false;
    if (body.code && user.totpSecretEnc) ok = totpFor(user.email, decryptSecret(user.totpSecretEnc)).validate({ token: body.code, window: 1 }) !== null;
    else if (body.password) ok = await verifyPassword(user.passwordHash, body.password);
    if (!ok) {
      await this.recordFailure(user.id, user.failedLogins);
      throw new ApiError(401, 'bad_code', 'That is not right');
    }
  }

  // ---- authenticator enrolment ----------------------------------------------

  async enrollStart(auth: AuthContext, password?: string): Promise<{ secret: string; otpauthUrl: string; qrSvg: string }> {
    const user = await this.user(auth.userId);
    if (user.totpEnrolledAt) {
      // Re-enrolling an existing authenticator needs a full session and the password,
      // so a stolen password alone can never replace the second factor.
      if (auth.stage !== 'full' || !password || !(await verifyPassword(user.passwordHash, password))) {
        throw new ApiError(403, 'reauth', 'Enter your password to change the authenticator');
      }
    }
    const secret = new OTPAuth.Secret({ size: 20 });
    const totp = totpFor(user.email, secret.base32);
    await this.db.update(users).set({ totpPendingEnc: encryptSecret(secret.base32) }).where(eq(users.id, user.id));
    const otpauthUrl = totp.toString();
    const qrSvg = await QRCode.toString(otpauthUrl, { type: 'svg', margin: 1, color: { dark: '#0c1413', light: '#ffffff' } });
    return { secret: secret.base32, otpauthUrl, qrSvg };
  }

  async enrollConfirm(auth: AuthContext, code: string): Promise<string[]> {
    const user = await this.user(auth.userId);
    if (!user.totpPendingEnc) throw badRequest('Start the authenticator setup again');
    const secret = decryptSecret(user.totpPendingEnc);
    if (totpFor(user.email, secret).validate({ token: code.replace(/\s/g, ''), window: 1 }) === null) {
      throw new ApiError(401, 'bad_code', 'That code is not right. Check the time on your phone and try again.');
    }
    await this.db.update(users).set({ totpSecretEnc: user.totpPendingEnc, totpPendingEnc: null, totpEnrolledAt: new Date().toISOString() }).where(eq(users.id, user.id));
    const codes = await this.replaceBackupCodes(user.id);
    await this.sessions.upgrade(auth.sessionId);
    return codes;
  }

  private async replaceBackupCodes(userId: string): Promise<string[]> {
    const codes = newBackupCodes();
    await this.db.transaction(async (tx) => {
      await tx.delete(backupCodes).where(eq(backupCodes.userId, userId));
      await tx.insert(backupCodes).values(codes.map((c) => ({ userId, codeHash: sha256(normalizeBackupCode(c)) })));
    });
    return codes;
  }

  async regenerateBackupCodes(auth: AuthContext, password: string): Promise<string[]> {
    const user = await this.user(auth.userId);
    if (!(await verifyPassword(user.passwordHash, password))) throw new ApiError(403, 'reauth', 'That password is not right');
    return this.replaceBackupCodes(user.id);
  }

  async backupCodesLeft(userId: string): Promise<number> {
    const r = await this.db.select({ n: sql<number>`count(*)::int` }).from(backupCodes).where(and(eq(backupCodes.userId, userId), isNull(backupCodes.usedAt)));
    return r[0].n;
  }

  async changePassword(auth: AuthContext, current: string, next: string): Promise<void> {
    const user = await this.user(auth.userId);
    if (!(await verifyPassword(user.passwordHash, current))) throw new ApiError(403, 'reauth', 'Your current password is not right');
    await this.db.update(users).set({ passwordHash: await hashPassword(next), updatedAt: new Date().toISOString() }).where(eq(users.id, user.id));
    await this.sessions.revokeAllFor(user.id, auth.sessionId);
  }

  async me(auth: AuthContext): Promise<Me> {
    const user = await this.user(auth.userId);
    let household: Me['household'] = null;
    if (auth.householdId) {
      const h = await this.db.select().from(households).where(eq(households.id, auth.householdId)).limit(1);
      if (h[0]) household = { id: h[0].id, name: h[0].name, role: auth.role as Role, setupCompleted: !!h[0].setupCompletedAt };
    }
    return { user: { id: user.id, name: user.name, email: user.email, totpEnrolled: !!user.totpEnrolledAt }, household, sessionId: auth.sessionId };
  }

  // ---- invites and resets (FR-HHD-1, FR-SEC-5) ----------------------------

  async createInvite(householdId: string, createdBy: string | null, kind: 'invite' | 'reset', forUserId: string | null = null): Promise<{ url: string; invite: InviteInfo }> {
    const token = newToken(24);
    const hours = kind === 'invite' ? INVITE_HOURS : RESET_HOURS;
    const id = randomUUID();
    if (kind === 'reset' && forUserId) {
      // Only one live reset link per person.
      await this.db.update(invites).set({ revokedAt: new Date().toISOString() })
        .where(and(eq(invites.forUserId, forUserId), eq(invites.kind, 'reset'), isNull(invites.usedAt), isNull(invites.revokedAt)));
    }
    const [row] = await this.db.insert(invites).values({
      id, householdId, kind, role: kind === 'invite' ? 'member' : 'member', forUserId, tokenHash: sha256(token), createdBy,
      expiresAt: new Date(Date.now() + hours * 3_600_000).toISOString(),
    }).returning();
    const url = `${config().APP_URL.replace(/\/$/, '')}/join/${token}`;
    return { url, invite: { id: row.id, kind, role: row.role, forUserId, expiresAt: row.expiresAt, createdAt: row.createdAt } };
  }

  async listInvites(householdId: string): Promise<InviteInfo[]> {
    const rows = await this.db.select().from(invites)
      .where(and(eq(invites.householdId, householdId), isNull(invites.usedAt), isNull(invites.revokedAt), gt(invites.expiresAt, new Date().toISOString())));
    return rows.map((r) => ({ id: r.id, kind: r.kind as 'invite' | 'reset', role: r.role, forUserId: r.forUserId, expiresAt: r.expiresAt, createdAt: r.createdAt }));
  }

  async revokeInvite(householdId: string, id: string): Promise<void> {
    const r = await this.db.update(invites).set({ revokedAt: new Date().toISOString() })
      .where(and(eq(invites.id, id), eq(invites.householdId, householdId), isNull(invites.usedAt))).returning({ id: invites.id });
    if (!r.length) throw notFound('Invite not found');
  }

  private async findInvite(token: string) {
    const rows = await this.db.select({ i: invites, h: { name: households.name } }).from(invites)
      .innerJoin(households, eq(households.id, invites.householdId))
      .where(eq(invites.tokenHash, sha256(token))).limit(1);
    return rows[0] ?? null;
  }

  async describeInvite(token: string) {
    const r = await this.findInvite(token);
    if (!r) return { valid: false, reason: 'This link is not valid. Ask for a new one.' };
    const reason = r.i.usedAt ? 'This link was already used.' : r.i.revokedAt ? 'This link was cancelled. Ask for a new one.' : Date.parse(r.i.expiresAt) < Date.now() ? 'This link has expired. Ask for a new one.' : null;
    let forName: string | null = null;
    let forEmail: string | null = null;
    if (r.i.forUserId) {
      const u = await this.db.select({ name: users.name, email: users.email }).from(users).where(eq(users.id, r.i.forUserId)).limit(1);
      forName = u[0]?.name ?? null;
      forEmail = u[0]?.email ?? null;
    }
    return { valid: !reason, reason, kind: r.i.kind, role: r.i.role, householdName: r.h.name, expiresAt: r.i.expiresAt, forName, forEmail };
  }

  async join(req: Request, res: Response, token: string, body: { name?: string; email?: string; password: string }): Promise<LoginStage> {
    const r = await this.findInvite(token);
    if (!r || r.i.usedAt || r.i.revokedAt || Date.parse(r.i.expiresAt) < Date.now()) {
      throw new ApiError(410, 'link_invalid', 'This link is not valid any more. Ask for a new one.');
    }
    const inv = r.i;
    const passwordHash = await hashPassword(body.password);
    let userId: string;
    if (inv.kind === 'invite') {
      if (!body.name?.trim() || !body.email?.trim()) throw badRequest('Name and email are needed');
      const exists = await this.db.select({ id: users.id }).from(users).where(sql`lower(${users.email}) = lower(${body.email.trim()})`).limit(1);
      if (exists.length) throw conflict('An account with that email already exists');
      userId = randomUUID();
      const uid = userId;
      await this.dbs.write({ householdId: inv.householdId, userId: uid }, async (tx: Tx) => {
        await tx.insert(users).values({ id: uid, email: body.email!.trim(), name: body.name!.trim(), passwordHash });
        const m = { id: randomUUID(), householdId: inv.householdId, userId: uid, role: inv.role, updatedBy: uid };
        await tx.insert(memberships).values(m);
        await this.audit.created(tx, { householdId: inv.householdId, userId: uid }, 'membership', { ...m });
        await tx.update(invites).set({ usedAt: new Date().toISOString() }).where(eq(invites.id, inv.id));
      });
    } else {
      if (!inv.forUserId) throw notFound();
      userId = inv.forUserId;
      await this.db.transaction(async (tx) => {
        await tx.update(users).set({ passwordHash, totpSecretEnc: null, totpPendingEnc: null, totpEnrolledAt: null, failedLogins: 0, lockedUntil: null }).where(eq(users.id, userId));
        await tx.delete(backupCodes).where(eq(backupCodes.userId, userId));
        await tx.update(invites).set({ usedAt: new Date().toISOString() }).where(eq(invites.id, inv.id));
      });
      await this.sessions.revokeAllFor(userId);
    }
    await this.sessions.start(res, req, userId, 'password');
    return 'enroll';
  }

  /** Owner resets the Member's sign-in: signs them out everywhere and returns a reset link. */
  async resetMember(householdId: string, ownerId: string, memberUserId: string) {
    const m = await this.db.select().from(memberships).where(and(eq(memberships.householdId, householdId), eq(memberships.userId, memberUserId), isNull(memberships.deletedAt))).limit(1);
    if (!m[0]) throw notFound('Member not found');
    if (memberUserId === ownerId) throw badRequest('Use Security to change your own sign-in');
    await this.sessions.revokeAllFor(memberUserId);
    return this.createInvite(householdId, ownerId, 'reset', memberUserId);
  }

  /** Server command for a locked-out Owner (docs/runbooks/recovery.md). */
  async resetOwnerLink(email: string): Promise<string> {
    const rows = await this.db.select({ u: users, m: memberships }).from(users).innerJoin(memberships, eq(memberships.userId, users.id))
      .where(and(sql`lower(${users.email}) = lower(${email})`, eq(memberships.role, 'owner'))).limit(1);
    if (!rows[0]) throw new Error(`No Owner with email ${email}`);
    await this.sessions.revokeAllFor(rows[0].u.id);
    const { url } = await this.createInvite(rows[0].m.householdId, null, 'reset', rows[0].u.id);
    return url;
  }
}
