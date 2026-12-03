import {
  ArgumentsHost, Catch, createParamDecorator, ExceptionFilter, ExecutionContext, HttpException, HttpStatus, Logger,
  SetMetadata,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { ZodError, type ZodType } from 'zod';
import type { Role } from '@wallet/shared';

/** What the auth guard attaches to a request. */
export interface AuthContext {
  userId: string;
  sessionId: string;
  stage: 'password' | 'full';
  householdId: string | null;
  role: Role | null;
  name: string;
}

/** A signed-in request inside a household. */
export interface HouseholdAuth extends AuthContext {
  householdId: string;
  role: Role;
}

export type AuthedRequest = Request & { auth?: AuthContext; requestId?: string };

export class ApiError extends HttpException {
  constructor(status: number, readonly code: string, message: string, readonly details?: unknown) {
    super({ error: { code, message, details } }, status);
  }
}

export const badRequest = (message: string, details?: unknown) => new ApiError(400, 'bad_request', message, details);
export const notFound = (what = 'Not found') => new ApiError(404, 'not_found', what);
export const forbidden = (message = 'You cannot do that') => new ApiError(403, 'forbidden', message);
export const conflict = (message: string) => new ApiError(409, 'conflict', message);
export const unauthorized = (message = 'Sign in to continue') => new ApiError(401, 'unauthorized', message);

/** Parse a request body or query with zod; a failure becomes a 400 with field errors. */
export function parse<T>(schema: ZodType<T>, value: unknown): T {
  const r = schema.safeParse(value);
  if (!r.success) {
    throw new ApiError(400, 'validation', 'Some fields are not valid', r.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })));
  }
  return r.data;
}

@Catch()
export class ErrorFilter implements ExceptionFilter {
  private readonly log = new Logger('Http');

  catch(exception: unknown, host: ArgumentsHost): void {
    const res = host.switchToHttp().getResponse<Response>();
    const req = host.switchToHttp().getRequest<AuthedRequest>();
    if (res.headersSent) return;
    if (exception instanceof ApiError) {
      res.status(exception.getStatus()).json(exception.getResponse());
      return;
    }
    if (exception instanceof ZodError) {
      res.status(400).json({ error: { code: 'validation', message: 'Some fields are not valid' } });
      return;
    }
    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const r = exception.getResponse();
      const message = typeof r === 'string' ? r : (r as { message?: string }).message ?? exception.message;
      res.status(status).json({ error: { code: HttpStatus[status]?.toLowerCase() ?? 'error', message: String(message) } });
      return;
    }
    // Never log request bodies: they hold amounts (NFR-SEC-3).
    this.log.error(`${req.method} ${req.path} failed: ${(exception as Error)?.stack ?? String(exception)}`);
    res.status(500).json({ error: { code: 'internal', message: 'Something went wrong. Please try again.' } });
  }
}

export const IS_PUBLIC = 'wallet:public';
export const ALLOW_STAGE = 'wallet:allow-stage';
export const OWNER_ONLY = 'wallet:owner-only';
export const NO_HOUSEHOLD = 'wallet:no-household';

/** No sign-in needed. */
export const Public = () => SetMetadata(IS_PUBLIC, true);
/** Reachable after the password step, before 2FA (enrolment and verification). */
export const PasswordStage = () => SetMetadata(ALLOW_STAGE, 'password');
/** Only the household Owner. */
export const OwnerOnly = () => SetMetadata(OWNER_ONLY, true);
/** Signed in, but a household membership is not required. */
export const NoHousehold = () => SetMetadata(NO_HOUSEHOLD, true);

export const Auth = createParamDecorator((_: unknown, ctx: ExecutionContext): HouseholdAuth => {
  const req = ctx.switchToHttp().getRequest<AuthedRequest>();
  if (!req.auth) throw unauthorized();
  return req.auth as HouseholdAuth;
});

export const RequestId = createParamDecorator((_: unknown, ctx: ExecutionContext): string | undefined => {
  return ctx.switchToHttp().getRequest<AuthedRequest>().requestId;
});

export function clientIp(req: Request): string {
  return req.ip ?? req.socket.remoteAddress ?? 'unknown';
}
