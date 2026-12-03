import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Api, errorText } from '../../core/api';
import { Session } from '../../core/session';
import { WlOtp, WlSwitch } from '../../ui/ui';

/** The second factor: authenticator code or a backup code (FR-SEC-1, FR-SEC-4). */
@Component({
  selector: 'wl-verify-page',
  imports: [WlOtp, WlSwitch],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div class="wl-auth">
    <form class="wl-page wl-page-narrow wl-stack-lg" (submit)="submit(); $event.preventDefault()">
      <div class="wl-stack">
        <h1 class="wl-auth-brand">Check it's you</h1>
        <p class="wl-muted">{{ useBackup() ? 'Enter one of your backup codes. Each code works once.' : 'Enter the 6-digit code from your authenticator app.' }}</p>
      </div>
      @if (useBackup()) {
        <div class="wl-field" [class.wl-field-error]="!!error()">
          <label for="vf-backup">Backup code</label>
          <div class="wl-field-box"><input id="vf-backup" class="wl-mono" autocomplete="one-time-code" autocapitalize="off" spellcheck="false" placeholder="xxxx-xxxx-xxxx" [value]="backup()" (input)="backup.set(val($event))" /></div>
          @if (error()) {
            <span class="wl-field-help" role="alert">{{ error() }}</span>
          }
        </div>
      } @else {
        <wl-otp [value]="code()" (valueChange)="code.set($event)" [error]="error()" (complete)="submit()" />
      }
      <div class="wl-row-between">
        <span id="vf-trust-label">Trust this device for 30 days</span>
        <wl-switch [checked]="trust()" (checkedChange)="trust.set($event)" label="Trust this device for 30 days" />
      </div>
      <button type="submit" class="wl-btn wl-btn-primary wl-btn-block" [disabled]="busy() || !ready()">{{ busy() ? 'Checking…' : 'Continue' }}</button>
      <button type="button" class="wl-btn wl-btn-ghost wl-btn-block" (click)="toggle()">{{ useBackup() ? 'Use the authenticator app' : 'Use a backup code instead' }}</button>
      <button type="button" class="wl-btn wl-btn-ghost wl-btn-block" (click)="cancel()">Cancel</button>
    </form>
  </div>`,
})
export class VerifyPage {
  private readonly api = inject(Api);
  private readonly session = inject(Session);
  private readonly router = inject(Router);
  readonly code = signal('');
  readonly backup = signal('');
  readonly useBackup = signal(false);
  readonly trust = signal(false);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);

  val(e: Event): string {
    return (e.target as HTMLInputElement).value;
  }

  ready(): boolean {
    return this.useBackup() ? this.backup().trim().length >= 8 : this.code().length === 6;
  }

  toggle(): void {
    this.useBackup.update((b) => !b);
    this.error.set(null);
  }

  async submit(): Promise<void> {
    if (this.busy() || !this.ready()) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      const body = this.useBackup() ? { backupCode: this.backup().trim(), trustDevice: this.trust() } : { code: this.code(), trustDevice: this.trust() };
      await this.api.post('/auth/verify', body);
      await this.session.refresh();
      await this.router.navigateByUrl(this.session.home());
    } catch (e) {
      this.error.set(errorText(e));
      this.code.set('');
    } finally {
      this.busy.set(false);
    }
  }

  async cancel(): Promise<void> {
    await this.session.signOut();
    await this.router.navigateByUrl('/signin');
  }
}
