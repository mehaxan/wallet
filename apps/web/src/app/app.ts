import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { Api, errorText } from './core/api';
import { Session } from './core/session';
import { AppLock, Theme, Toasts, Updates } from './core/ui-state';
import { WlIcon, WlOtp } from './ui/ui';

@Component({
  selector: 'wl-root',
  imports: [RouterOutlet, WlIcon, WlOtp],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (updates.required()) {
      <div class="wl-update is-required" role="alert">This version is out of date. <button type="button" class="wl-toast-action" (click)="updates.reload()">Update now</button></div>
    } @else if (updates.available()) {
      <div class="wl-update" role="status">New version available <button type="button" class="wl-toast-action" (click)="updates.reload()">Reload</button></div>
    }
    <router-outlet />
    @if (toasts.current(); as t) {
      <div class="wl-toast" [class.is-danger]="t.tone === 'danger'" role="status" aria-live="polite">
        <wl-icon [name]="t.tone === 'danger' ? 'close' : 'check'" [size]="18" cls="wl-toast-icon" />
        <span class="wl-toast-msg">{{ t.message }}</span>
        @if (t.actionLabel) {
          <button type="button" class="wl-toast-action" (click)="t.action?.(); toasts.dismiss()">{{ t.actionLabel }}</button>
        }
      </div>
    }
    @if (lock.locked() && session.state() === 'ready') {
      <div class="wl-lock" role="dialog" aria-modal="true" aria-label="Locked">
        <div class="wl-lock-box">
          <div class="wl-empty-disc"><wl-icon name="lock" [size]="28" /></div>
          <h1 class="wl-appbar-title">Wallet is locked</h1>
          <p class="wl-field-help">Enter the code from your authenticator app to continue.</p>
          <wl-otp [value]="code()" (valueChange)="code.set($event)" [error]="error()" (complete)="unlock($event)" />
          <button type="button" class="wl-btn wl-btn-ghost" (click)="signOut()">Sign out instead</button>
        </div>
      </div>
    }
  `,
})
export class App {
  readonly updates = inject(Updates);
  readonly toasts = inject(Toasts);
  readonly lock = inject(AppLock);
  readonly session = inject(Session);
  private readonly api = inject(Api);
  readonly code = signal('');
  readonly error = signal<string | null>(null);

  constructor() {
    inject(Theme);
  }

  async unlock(code: string): Promise<void> {
    try {
      await this.api.post('/auth/unlock', { code });
      this.lock.locked.set(false);
      this.error.set(null);
    } catch (e) {
      this.error.set(errorText(e));
    }
    this.code.set('');
  }

  async signOut(): Promise<void> {
    await this.session.signOut();
    this.lock.locked.set(false);
    location.assign('/signin');
  }
}
