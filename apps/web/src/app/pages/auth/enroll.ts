import { ChangeDetectionStrategy, Component, inject, signal, type OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { Api, errorText } from '../../core/api';
import { Session } from '../../core/session';
import { WlBanner, WlSteps } from '../../ui/ui';
import { WlBackupCodes, WlTotpSetup, type TotpStart } from './totp';

/** Add an authenticator app, then save the backup codes (FR-SEC-1, FR-SEC-4). */
@Component({
  selector: 'wl-enroll-page',
  imports: [WlBanner, WlSteps, WlTotpSetup, WlBackupCodes],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div class="wl-auth">
    <div class="wl-page wl-page-narrow wl-stack-lg">
      <wl-steps [step]="codes() ? 2 : 1" [total]="2" />
      @if (codes(); as list) {
        <div class="wl-stack">
          <h1 class="wl-auth-brand">Save your backup codes</h1>
          <p class="wl-muted">If you lose your phone, each code lets you sign in once. Store them somewhere other than your phone.</p>
        </div>
        <wl-backup-codes [codes]="list" />
        <label class="wl-row" for="en-saved"><input id="en-saved" type="checkbox" [checked]="saved()" (change)="saved.set(!saved())" /> I saved these codes</label>
        <button type="button" class="wl-btn wl-btn-primary wl-btn-block" [disabled]="!saved() || busy()" (click)="finish()">Continue</button>
      } @else {
        <div class="wl-stack">
          <h1 class="wl-auth-brand">Add your authenticator</h1>
          <p class="wl-muted">Wallet asks for a code from your phone when you sign in on a new device.</p>
        </div>
        @if (error()) {
          <wl-banner tone="danger" icon="alert" title="Could not start">{{ error() }}</wl-banner>
          <button type="button" class="wl-btn wl-btn-block" (click)="begin()">Try again</button>
        } @else if (start(); as s) {
          <wl-totp-setup [start]="s" (done)="codes.set($event)" />
        } @else {
          <p class="wl-muted">Preparing…</p>
        }
      }
    </div>
  </div>`,
})
export class EnrollPage implements OnInit {
  private readonly api = inject(Api);
  private readonly session = inject(Session);
  private readonly router = inject(Router);
  readonly start = signal<TotpStart | null>(null);
  readonly codes = signal<string[] | null>(null);
  readonly saved = signal(false);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);

  async ngOnInit(): Promise<void> {
    await this.session.ready();
    const s = this.session.state();
    if (s === 'signed-out') return void this.router.navigateByUrl('/signin');
    if (s === 'second-factor') return void this.router.navigateByUrl('/verify');
    if (s === 'ready') return void this.router.navigateByUrl(this.session.home());
    await this.begin();
  }

  async begin(): Promise<void> {
    this.error.set(null);
    try {
      this.start.set(await this.api.post<TotpStart>('/auth/totp/start', {}));
    } catch (e) {
      this.error.set(errorText(e));
    }
  }

  async finish(): Promise<void> {
    this.busy.set(true);
    try {
      await this.session.refresh();
      await this.router.navigateByUrl(this.session.home());
    } finally {
      this.busy.set(false);
    }
  }
}
