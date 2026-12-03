import { Body, Controller, Delete, Get, HttpCode, Param, Post, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { MIN_PASSWORD_LENGTH, type SessionInfo } from '@wallet/shared';
import { Auth, clientIp, NoHousehold, notFound, OwnerOnly, parse, PasswordStage, Public, type AuthContext, type AuthedRequest, type HouseholdAuth } from '../common/http';
import { AuthService } from './auth.service';
import { authLimiter } from './rate-limit';
import { SessionsService } from './sessions.service';

const COMMON = new Set(['password1234', '123456789012', 'qwertyuiopas', 'passwordpassword', 'iloveyou1234', 'bangladesh123', 'dhaka1234567']);
const password = z.string().min(MIN_PASSWORD_LENGTH, `Use at least ${MIN_PASSWORD_LENGTH} characters`).max(200)
  .refine((p) => !COMMON.has(p.toLowerCase()), 'That password is too common');
const email = z.string().trim().email('Enter a valid email').max(200);
const name = z.string().trim().min(1, 'Enter a name').max(60);
const code = z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit code');

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService, private readonly sessions: SessionsService) {}

  @Public()
  @Get('setup')
  async setupStatus() {
    return { open: await this.auth.setupOpen() };
  }

  @Public()
  @Post('setup')
  @HttpCode(200)
  async setup(@Req() req: Request, @Res({ passthrough: true }) res: Response, @Body() body: unknown) {
    authLimiter.check(`setup:${clientIp(req)}`);
    const b = parse(z.object({ token: z.string().min(1), householdName: name, name, email, password }), body);
    return { stage: await this.auth.setup(req, res, b) };
  }

  @Public()
  @Post('login')
  @HttpCode(200)
  async login(@Req() req: Request, @Res({ passthrough: true }) res: Response, @Body() body: unknown) {
    authLimiter.check(`login:${clientIp(req)}`);
    const b = parse(z.object({ email: z.string().trim().min(1), password: z.string().min(1).max(200) }), body);
    return { stage: await this.auth.login(req, res, b.email, b.password) };
  }

  @PasswordStage()
  @Post('verify')
  @HttpCode(200)
  async verify(@Req() req: AuthedRequest, @Res({ passthrough: true }) res: Response, @Body() body: unknown) {
    authLimiter.check(`verify:${clientIp(req)}`);
    const b = parse(z.object({ code: code.optional(), backupCode: z.string().trim().min(8).max(20).optional(), trustDevice: z.boolean().optional() })
      .refine((x) => x.code || x.backupCode, 'Enter a code'), body);
    await this.auth.verify(res, req.auth!, b);
    return { stage: 'done' };
  }

  @PasswordStage()
  @Post('totp/start')
  @HttpCode(200)
  async enrollStart(@Req() req: AuthedRequest, @Body() body: unknown) {
    const b = parse(z.object({ password: z.string().optional() }), body ?? {});
    return this.auth.enrollStart(req.auth!, b.password);
  }

  @PasswordStage()
  @Post('totp/confirm')
  @HttpCode(200)
  async enrollConfirm(@Req() req: AuthedRequest, @Body() body: unknown) {
    authLimiter.check(`verify:${clientIp(req)}`);
    const b = parse(z.object({ code }), body);
    return { backupCodes: await this.auth.enrollConfirm(req.auth!, b.code) };
  }

  @Public()
  @Get('me')
  async me(@Req() req: AuthedRequest) {
    if (!req.auth) return { signedIn: false };
    if (req.auth.stage === 'password') {
      // Mid sign-in: either enter a code, or (new or reset account) add an authenticator first.
      const me = await this.auth.me(req.auth);
      return { signedIn: false, stage: me.user.totpEnrolled ? 'second_factor' : 'enroll' };
    }
    return { signedIn: true, ...(await this.auth.me(req.auth)) };
  }

  @Public()
  @Post('logout')
  @HttpCode(200)
  async logout(@Req() req: AuthedRequest, @Res({ passthrough: true }) res: Response) {
    await this.sessions.end(res, req.auth?.sessionId ?? null);
    return { ok: true };
  }

  @NoHousehold()
  @Post('unlock')
  @HttpCode(200)
  async unlock(@Req() req: AuthedRequest, @Body() body: unknown) {
    authLimiter.check(`unlock:${clientIp(req)}`);
    const b = parse(z.object({ code: code.optional(), password: z.string().optional() }), body);
    await this.auth.unlock(req.auth!, b);
    return { ok: true };
  }

  @NoHousehold()
  @Post('password')
  @HttpCode(200)
  async changePassword(@Req() req: AuthedRequest, @Body() body: unknown) {
    const b = parse(z.object({ current: z.string().min(1), next: password }), body);
    await this.auth.changePassword(req.auth!, b.current, b.next);
    return { ok: true };
  }

  @NoHousehold()
  @Post('backup-codes')
  @HttpCode(200)
  async regenerate(@Req() req: AuthedRequest, @Body() body: unknown) {
    const b = parse(z.object({ password: z.string().min(1) }), body);
    return { backupCodes: await this.auth.regenerateBackupCodes(req.auth!, b.password) };
  }

  @NoHousehold()
  @Get('security')
  async security(@Req() req: AuthedRequest): Promise<{ sessions: SessionInfo[]; backupCodesLeft: number }> {
    const auth = req.auth as AuthContext;
    const rows = await this.sessions.list(auth.userId);
    return {
      sessions: rows.sort((a, b) => b.lastSeenAt.localeCompare(a.lastSeenAt)).map((s) => ({
        id: s.id, device: s.device, createdAt: s.createdAt, lastSeenAt: s.lastSeenAt, trustedUntil: null, current: s.id === auth.sessionId,
      })),
      backupCodesLeft: await this.auth.backupCodesLeft(auth.userId),
    };
  }

  @NoHousehold()
  @Delete('sessions/:id')
  async revokeSession(@Req() req: AuthedRequest, @Param('id') id: string) {
    const mine = await this.sessions.list(req.auth!.userId);
    if (!mine.some((s) => s.id === id)) throw notFound('Session not found');
    await this.sessions.revoke([id]);
    return { ok: true };
  }

  @NoHousehold()
  @Post('sessions/revoke-others')
  @HttpCode(200)
  async revokeOthers(@Req() req: AuthedRequest) {
    const ids = await this.sessions.revokeAllFor(req.auth!.userId, req.auth!.sessionId);
    return { revoked: ids.length };
  }
}

@Controller()
export class InviteController {
  constructor(private readonly auth: AuthService) {}

  @OwnerOnly()
  @Post('household/invites')
  @HttpCode(201)
  createInvite(@Auth() a: HouseholdAuth) {
    return this.auth.createInvite(a.householdId, a.userId, 'invite');
  }

  @OwnerOnly()
  @Get('household/invites')
  listInvites(@Auth() a: HouseholdAuth) {
    return this.auth.listInvites(a.householdId);
  }

  @OwnerOnly()
  @Delete('household/invites/:id')
  async revokeInvite(@Auth() a: HouseholdAuth, @Param('id') id: string) {
    await this.auth.revokeInvite(a.householdId, id);
    return { ok: true };
  }

  @OwnerOnly()
  @Post('household/members/:userId/reset')
  @HttpCode(201)
  resetMember(@Auth() a: HouseholdAuth, @Param('userId') userId: string) {
    return this.auth.resetMember(a.householdId, a.userId, userId);
  }

  @Public()
  @Get('join/:token')
  async describe(@Req() req: Request, @Param('token') token: string) {
    authLimiter.check(`join:${clientIp(req)}`);
    return this.auth.describeInvite(token);
  }

  @Public()
  @Post('join/:token')
  @HttpCode(200)
  async join(@Req() req: Request, @Res({ passthrough: true }) res: Response, @Param('token') token: string, @Body() body: unknown) {
    authLimiter.check(`join:${clientIp(req)}`);
    const b = parse(z.object({ name: name.optional(), email: email.optional(), password }), body);
    return { stage: await this.auth.join(req, res, token, b) };
  }
}
