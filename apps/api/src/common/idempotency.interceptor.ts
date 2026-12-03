import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { and, eq, lt } from 'drizzle-orm';
import type { Response } from 'express';
import { from, of, switchMap, tap } from 'rxjs';
import { DbService } from '../db/db.service';
import { idempotencyKeys } from '../db/schema';
import type { AuthedRequest } from './http';

const WRITE = new Set(['POST', 'PATCH', 'PUT', 'DELETE']);

/**
 * Replays of a write with the same Idempotency-Key return the first response
 * instead of running again (NFR-OFL-1). Creates are also idempotent by their
 * client UUIDs; this covers updates and deletes sent twice by the queue.
 */
@Injectable()
export class IdempotencyInterceptor implements NestInterceptor {
  private lastPrune = 0;

  constructor(private readonly dbs: DbService) {}

  intercept(ctx: ExecutionContext, next: CallHandler) {
    const req = ctx.switchToHttp().getRequest<AuthedRequest>();
    const res = ctx.switchToHttp().getResponse<Response>();
    const key = req.headers['idempotency-key'];
    const hh = req.auth?.householdId;
    if (!WRITE.has(req.method) || typeof key !== 'string' || !key || key.length > 100 || !hh || req.auth?.stage !== 'full') return next.handle();
    const db = this.dbs.db;
    return from(db.select().from(idempotencyKeys).where(and(eq(idempotencyKeys.householdId, hh), eq(idempotencyKeys.key, key))).limit(1)).pipe(
      switchMap((rows) => {
        if (rows[0]) {
          res.status(rows[0].status);
          res.setHeader('Idempotent-Replay', 'true');
          return of(rows[0].response);
        }
        return next.handle().pipe(
          tap((body) => {
            void db.insert(idempotencyKeys).values({ householdId: hh, key, userId: req.auth!.userId, status: res.statusCode, response: body ?? null }).onConflictDoNothing()
              .then(() => this.prune()).catch(() => undefined);
          }),
        );
      }),
    );
  }

  private async prune(): Promise<void> {
    if (Date.now() - this.lastPrune < 3_600_000) return;
    this.lastPrune = Date.now();
    await this.dbs.db.delete(idempotencyKeys).where(lt(idempotencyKeys.createdAt, new Date(Date.now() - 30 * 86_400_000).toISOString()));
  }
}
