import { Injectable } from '@nestjs/common';
import { DbService } from '../db/db.service';

type Listener = (event: { type: 'changed' } | { type: 'signed-out' }) => void;

/**
 * In-process pub/sub per household. After each committed write the household
 * channel is poked; connected devices then pull /sync/changes (FR-HHD-2).
 * One API instance is enough for a household; with several instances this
 * would move to Postgres LISTEN/NOTIFY.
 */
@Injectable()
export class EventsService {
  private readonly channels = new Map<string, Set<Listener>>();
  private readonly sessionListeners = new Map<string, Set<Listener>>();

  constructor(db: DbService) {
    db.onCommit((householdId) => this.publish(householdId));
  }

  subscribe(householdId: string, sessionId: string, fn: Listener): () => void {
    const set = this.channels.get(householdId) ?? new Set();
    set.add(fn);
    this.channels.set(householdId, set);
    const s = this.sessionListeners.get(sessionId) ?? new Set();
    s.add(fn);
    this.sessionListeners.set(sessionId, s);
    return () => {
      set.delete(fn);
      s.delete(fn);
      if (!set.size) this.channels.delete(householdId);
      if (!s.size) this.sessionListeners.delete(sessionId);
    };
  }

  publish(householdId: string): void {
    for (const fn of this.channels.get(householdId) ?? []) fn({ type: 'changed' });
  }

  /** Tell a revoked session's open streams to sign out. */
  signOut(sessionIds: string[]): void {
    for (const id of sessionIds) for (const fn of this.sessionListeners.get(id) ?? []) fn({ type: 'signed-out' });
  }

  connectionCount(householdId: string): number {
    return this.channels.get(householdId)?.size ?? 0;
  }
}
