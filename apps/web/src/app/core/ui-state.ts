import { DOCUMENT } from '@angular/common';
import { effect, inject, Injectable, signal } from '@angular/core';
import { SwUpdate } from '@angular/service-worker';
import { Api } from './api';

export interface ToastMsg {
  id: number;
  message: string;
  tone?: 'danger';
  actionLabel?: string;
  action?: () => void;
}

/** One toast at a time, bottom of the screen (design: Toast). */
@Injectable({ providedIn: 'root' })
export class Toasts {
  readonly current = signal<ToastMsg | null>(null);
  private n = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;

  show(message: string, opts: Omit<ToastMsg, 'id' | 'message'> & { ms?: number } = {}): void {
    if (this.timer) clearTimeout(this.timer);
    const t = { id: ++this.n, message, ...opts };
    this.current.set(t);
    this.timer = setTimeout(() => this.current() === t && this.current.set(null), opts.ms ?? (opts.action ? 6000 : 3000));
  }

  error(message: string): void {
    this.show(message, { tone: 'danger', ms: 5000 });
  }

  dismiss(): void {
    this.current.set(null);
  }
}

export type ThemePref = 'dark' | 'light' | 'system';

/** Dark first; light theme and "match the phone" (FR-SET-4). */
@Injectable({ providedIn: 'root' })
export class Theme {
  private readonly doc = inject(DOCUMENT);
  readonly pref = signal<ThemePref>((localStorage.getItem('wl-theme') as ThemePref) || 'dark');
  private readonly media = window.matchMedia?.('(prefers-color-scheme: light)');
  private readonly systemLight = signal(!!this.media?.matches);

  constructor() {
    this.media?.addEventListener?.('change', (e) => this.systemLight.set(e.matches));
    effect(() => {
      const p = this.pref();
      localStorage.setItem('wl-theme', p);
      const t = p === 'system' ? (this.systemLight() ? 'light' : 'dark') : p;
      this.doc.documentElement.dataset['theme'] = t;
      this.doc.querySelector('meta[name="theme-color"]')?.setAttribute('content', t === 'light' ? '#f6f8f7' : '#0c1413');
    });
  }
}

/** "New version available · Reload" and the forced update on 426 (FR-VER-4/5). */
@Injectable({ providedIn: 'root' })
export class Updates {
  private readonly sw = inject(SwUpdate, { optional: true });
  private readonly api = inject(Api);
  readonly available = signal(false);
  readonly required = this.api.upgradeRequired;

  constructor() {
    if (this.sw?.isEnabled) {
      this.sw.versionUpdates.subscribe((e) => {
        if (e.type === 'VERSION_READY') this.available.set(true);
      });
      // Check when the app comes back to the foreground, and hourly.
      document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && void this.check());
      setInterval(() => void this.check(), 60 * 60 * 1000);
    }
  }

  async check(): Promise<void> {
    try {
      await this.sw?.checkForUpdate();
    } catch {
      // offline
    }
  }

  async reload(): Promise<void> {
    try {
      if (this.sw?.isEnabled) await this.sw.activateUpdate();
    } finally {
      location.reload();
    }
  }
}

/** Auto-lock after the app sits in the background (FR-SEC-3). */
@Injectable({ providedIn: 'root' })
export class AppLock {
  readonly minutes = signal(Number(localStorage.getItem('wl-lock-minutes') ?? 5));
  readonly locked = signal(false);
  private hiddenAt: number | null = null;

  constructor() {
    effect(() => localStorage.setItem('wl-lock-minutes', String(this.minutes())));
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') this.hiddenAt = Date.now();
      else if (this.hiddenAt && this.minutes() > 0 && Date.now() - this.hiddenAt > this.minutes() * 60_000) this.locked.set(true);
    });
  }
}
