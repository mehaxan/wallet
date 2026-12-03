import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { randomUUID } from 'node:crypto';
import { config } from '../config';
import { ALLOW_STAGE, ApiError, AuthedRequest, forbidden, IS_PUBLIC, NO_HOUSEHOLD, OWNER_ONLY, unauthorized } from '../common/http';
import { SessionsService } from './sessions.service';

const SAFE = new Set(['GET', 'HEAD', 'OPTIONS']);

/** Compare "1.2.3" style versions; pre-release suffixes are ignored. */
export function compareVersions(a: string, b: string): number {
  const pa = a.split('-')[0].split('.').map((x) => Number(x) || 0);
  const pb = b.split('-')[0].split('.').map((x) => Number(x) || 0);
  for (let i = 0; i < 3; i++) {
    if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) < (pb[i] ?? 0) ? -1 : 1;
  }
  return 0;
}

/**
 * One guard for every route:
 * - CSRF: state-changing requests must carry X-Wallet-Client. Browsers cannot
 *   add custom headers cross-site without a CORS preflight, which this API
 *   never allows; together with SameSite=Strict cookies this blocks CSRF.
 * - Version: clients older than MIN_CLIENT_VERSION get 426 (FR-VER-5).
 * - Session, 2FA stage, household membership and Owner-only routes.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private readonly reflector: Reflector, private readonly sessions: SessionsService) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<AuthedRequest>();
    req.requestId = randomUUID();
    const targets = [ctx.getHandler(), ctx.getClass()];

    if (!SAFE.has(req.method) && !req.headers['x-wallet-client']) {
      throw new ApiError(403, 'csrf', 'Missing client header');
    }
    const clientVersion = req.headers['x-app-version'];
    if (typeof clientVersion === 'string' && compareVersions(clientVersion, config().MIN_CLIENT_VERSION) < 0) {
      throw new ApiError(426, 'upgrade_required', 'A new version of Wallet is available. Reload to continue.');
    }

    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets);
    const auth = await this.sessions.resolve(req);
    if (auth) req.auth = auth;
    if (isPublic) return true;
    if (!auth) throw unauthorized();

    const allow = this.reflector.getAllAndOverride<string>(ALLOW_STAGE, targets);
    if (auth.stage === 'password' && allow !== 'password') {
      throw new ApiError(401, 'second_factor_required', 'Enter the code from your authenticator app');
    }
    const noHousehold = this.reflector.getAllAndOverride<boolean>(NO_HOUSEHOLD, targets);
    if (!noHousehold && allow !== 'password' && !auth.householdId) throw new ApiError(403, 'no_household', 'You are not in a household');
    if (this.reflector.getAllAndOverride<boolean>(OWNER_ONLY, targets) && auth.role !== 'owner') {
      throw forbidden('Only the Owner can do that');
    }
    return true;
  }
}
