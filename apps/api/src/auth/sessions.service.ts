import { Injectable } from '@nestjs/common';
import { and, eq, gt, isNull, ne } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import type { Request, Response } from 'express';
import { config } from '../config';
import { newToken, sha256 } from '../common/crypto';
import { EventsService } from '../common/events.service';
import { DbService } from '../db/db.service';
import { memberships, sessions, trustedDevices, users } from '../db/schema';
import type { AuthContext } from '../common/http';

export const SESSION_COOKIE = 'wl_session';
export const TRUST_COOKIE = 'wl_trust';
const SESSION_DAYS = 30;
const PASSWORD_STAGE_MINUTES = 15;
const TRUST_DAYS = 30;

function cookieOpts(maxAgeMs: number) {
  return {
    httpOnly: true,
    secure: config().NODE_ENV === 'production',
    sameSite: 'strict' as const,
    path: '/',
    maxAge: maxAgeMs,
  };
}

/** A short device label from the user agent, e.g. "Chrome on Android". */
export function deviceName(ua: string | undefined): string {
  const s = ua ?? '';
  const os = /Android/i.test(s) ? 'Android' : /iPhone|iPad/i.test(s) ? 'iOS' : /Windows/i.test(s) ? 'Windows' : /Mac OS X/i.test(s) ? 'macOS' : /Linux/i.test(s) ? 'Linux' : 'Unknown device';
  const browser = /Edg\//.test(s) ? 'Edge' : /Firefox\//.test(s) ? 'Firefox' : /Chrome\//.test(s) ? 'Chrome' : /Safari\//.test(s) ? 'Safari' : 'Browser';
  return `${browser} on ${os}`;
}

@Injectable()
export class SessionsService {
  constructor(private readonly dbs: DbService, private readonly events: EventsService) {}

  private get db() {
    return this.dbs.db;
  }

  /** Start a session at the given stage and set the cookie. */
  async start(res: Response, req: Request, userId: string, stage: 'password' | 'full'): Promise<string> {
    const token = newToken();
    const id = randomUUID();
    const ms = stage === 'full' ? SESSION_DAYS * 86_400_000 : PASSWORD_STAGE_MINUTES * 60_000;
    await this.db.insert(sessions).values({
      id, userId, tokenHash: sha256(token), stage, device: deviceName(req.headers['user-agent']),
      expiresAt: new Date(Date.now() + ms).toISOString(),
    });
    res.cookie(SESSION_COOKIE, token, cookieOpts(SESSION_DAYS * 86_400_000));
    return id;
  }

  /** Move a password-stage session to fully signed in. */
  async upgrade(sessionId: string): Promise<void> {
    await this.db.update(sessions).set({ stage: 'full', expiresAt: new Date(Date.now() + SESSION_DAYS * 86_400_000).toISOString() }).where(eq(sessions.id, sessionId));
  }

  async resolve(req: Request): Promise<AuthContext | null> {
    const token = (req.cookies as Record<string, string> | undefined)?.[SESSION_COOKIE];
    if (!token) return null;
    const now = new Date().toISOString();
    const rows = await this.db
      .select({ s: sessions, u: { id: users.id, name: users.name }, m: { householdId: memberships.householdId, role: memberships.role } })
      .from(sessions)
      .innerJoin(users, eq(users.id, sessions.userId))
      .leftJoin(memberships, and(eq(memberships.userId, users.id), isNull(memberships.deletedAt)))
      .where(and(eq(sessions.tokenHash, sha256(token)), isNull(sessions.revokedAt), gt(sessions.expiresAt, now)))
      .limit(1);
    const r = rows[0];
    if (!r) return null;
    // Sliding expiry, written at most every 5 minutes.
    if (Date.now() - Date.parse(r.s.lastSeenAt) > 5 * 60_000) {
      const patch: Partial<typeof sessions.$inferInsert> = { lastSeenAt: now };
      if (r.s.stage === 'full') patch.expiresAt = new Date(Date.now() + SESSION_DAYS * 86_400_000).toISOString();
      await this.db.update(sessions).set(patch).where(eq(sessions.id, r.s.id));
    }
    return {
      userId: r.u.id,
      sessionId: r.s.id,
      stage: r.s.stage === 'full' ? 'full' : 'password',
      householdId: r.m?.householdId ?? null,
      role: r.m?.role ?? null,
      name: r.u.name,
    };
  }

  async end(res: Response, sessionId: string | null): Promise<void> {
    if (sessionId) await this.revoke([sessionId]);
    res.clearCookie(SESSION_COOKIE, { path: '/' });
  }

  async revoke(ids: string[]): Promise<void> {
    for (const id of ids) await this.db.update(sessions).set({ revokedAt: new Date().toISOString() }).where(eq(sessions.id, id));
    this.events.signOut(ids);
  }

  async revokeAllFor(userId: string, exceptSessionId?: string): Promise<string[]> {
    const where = exceptSessionId
      ? and(eq(sessions.userId, userId), isNull(sessions.revokedAt), ne(sessions.id, exceptSessionId))
      : and(eq(sessions.userId, userId), isNull(sessions.revokedAt));
    const rows = await this.db.select({ id: sessions.id }).from(sessions).where(where);
    await this.revoke(rows.map((r) => r.id));
    if (!exceptSessionId) await this.db.delete(trustedDevices).where(eq(trustedDevices.userId, userId));
    return rows.map((r) => r.id);
  }

  async list(userId: string) {
    const now = new Date().toISOString();
    return this.db.select().from(sessions).where(and(eq(sessions.userId, userId), isNull(sessions.revokedAt), gt(sessions.expiresAt, now), eq(sessions.stage, 'full')));
  }

  /** "Trust this device for 30 days": skips the code step on this device only. */
  async trustDevice(res: Response, userId: string): Promise<void> {
    const token = newToken();
    await this.db.insert(trustedDevices).values({ userId, tokenHash: sha256(token), expiresAt: new Date(Date.now() + TRUST_DAYS * 86_400_000).toISOString() });
    res.cookie(TRUST_COOKIE, token, cookieOpts(TRUST_DAYS * 86_400_000));
  }

  async isTrusted(req: Request, userId: string): Promise<boolean> {
    const token = (req.cookies as Record<string, string> | undefined)?.[TRUST_COOKIE];
    if (!token) return false;
    const rows = await this.db.select({ id: trustedDevices.id }).from(trustedDevices)
      .where(and(eq(trustedDevices.tokenHash, sha256(token)), eq(trustedDevices.userId, userId), gt(trustedDevices.expiresAt, new Date().toISOString())))
      .limit(1);
    return rows.length > 0;
  }
}
