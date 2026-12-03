import { effect, inject, Injectable, signal } from '@angular/core';
import { Router } from '@angular/router';
import type { Me } from '@wallet/shared';
import { Api } from './api';

export type SessionState = 'loading' | 'signed-out' | 'second-factor' | 'enroll' | 'ready';
type MeResponse = ({ signedIn: true } & Me) | { signedIn: false; stage?: 'second_factor' | 'enroll' };

/** Who is signed in, and how far through sign-in they are (FR-SEC-1). */
@Injectable({ providedIn: 'root' })
export class Session {
  private readonly api = inject(Api);
  private readonly router = inject(Router);
  readonly state = signal<SessionState>('loading');
  readonly me = signal<Me | null>(null);
  private loaded: Promise<void> | null = null;

  constructor() {
    // Any API call that finds the session gone sends us back to sign-in.
    let first = true;
    effect(() => {
      this.api.signedOut();
      if (first) return void (first = false);
      if (this.state() === 'ready') void this.refresh().then(() => this.router.navigateByUrl('/signin'));
    });
  }

  ready(): Promise<void> {
    return (this.loaded ??= this.refresh());
  }

  async refresh(): Promise<void> {
    try {
      const r = await this.api.get<MeResponse>('/auth/me');
      if (r.signedIn) {
        this.me.set({ user: r.user, household: r.household, sessionId: r.sessionId });
        this.state.set(r.user.totpEnrolled ? 'ready' : 'enroll');
      } else {
        this.me.set(null);
        this.state.set(r.stage === 'second_factor' ? 'second-factor' : r.stage === 'enroll' ? 'enroll' : 'signed-out');
      }
    } catch (e) {
      // Offline at start: trust the cached identity so the app opens (NFR-OFL-1).
      const cached = localStorage.getItem('wl-me');
      if (cached) {
        this.me.set(JSON.parse(cached) as Me);
        this.state.set('ready');
      } else {
        this.state.set('signed-out');
        if (!(e instanceof Error)) throw e;
      }
    }
    const me = this.me();
    if (me) localStorage.setItem('wl-me', JSON.stringify(me));
    else localStorage.removeItem('wl-me');
  }

  /** Where to go after a sign-in step. */
  home(): string {
    const s = this.state();
    if (s === 'second-factor') return '/verify';
    if (s === 'enroll') return '/enroll';
    if (s !== 'ready') return '/signin';
    return this.me()?.household?.setupCompleted ? '/' : '/welcome';
  }

  get isOwner(): boolean {
    return this.me()?.household?.role === 'owner';
  }

  async signOut(): Promise<void> {
    try {
      await this.api.post('/auth/logout');
    } catch {
      // offline: the cookie stays, but local data goes
    }
    this.me.set(null);
    this.state.set('signed-out');
    localStorage.removeItem('wl-me');
  }
}
