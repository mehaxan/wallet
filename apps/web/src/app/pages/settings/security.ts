import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, signal, type OnInit } from '@angular/core';
import type { SessionInfo } from '@wallet/shared';
import { Api, errorText } from '../../core/api';
import { AppLock, Toasts } from '../../core/ui-state';
import { WlAppBar, WlDialog, WlSeg, WlSheet } from '../../ui/ui';
import { passwordOk, WlPasswordFields } from '../auth/password-fields';
import { WlBackupCodes, WlTotpSetup, type TotpStart } from '../auth/totp';

const LOCK_OPTIONS = [
  { value: '0', label: 'Off' }, { value: '1', label: '1 min' }, { value: '5', label: '5 min' }, { value: '15', label: '15 min' }, { value: '30', label: '30 min' },
];

/** Password, backup codes, authenticator, devices and auto-lock (FR-SEC-1 to 4). */
@Component({
  selector: 'wl-settings-security-page',
  imports: [DatePipe, WlAppBar, WlDialog, WlSeg, WlSheet, WlPasswordFields, WlBackupCodes, WlTotpSetup],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<wl-appbar title="Security and devices" [back]="true" />
  <div class="wl-page">
    <section class="wl-section">
      <div class="wl-section-head"><span class="wl-section-title">Devices signed in</span></div>
      <div class="wl-list">
        @for (s of sessions(); track s.id) {
          <div class="wl-prow">
            <span class="wl-prow-main">
              <span class="wl-prow-name">{{ s.device }}</span>
              <span class="wl-prow-meta">Last used {{ s.lastSeenAt | date: 'd MMM, h:mm a' }} · signed in {{ s.createdAt | date: 'd MMM y' }}</span>
            </span>
            @if (s.current) {
              <span class="wl-chip wl-chip-brand">This device</span>
            } @else {
              <button type="button" class="wl-btn" [disabled]="busy()" (click)="revoke(s)">Sign out</button>
            }
          </div>
        } @empty {
          <div class="wl-list-empty">Loading…</div>
        }
      </div>
      @if (sessions().length > 1) {
        <button type="button" class="wl-btn wl-btn-block" [disabled]="busy()" (click)="confirmOthers.set(true)">Sign out all other devices</button>
      }
    </section>

    <section class="wl-section">
      <div class="wl-section-head"><span class="wl-section-title">Auto-lock</span></div>
      <div class="wl-card wl-stack">
        <span class="wl-caption">Ask for a code when the app comes back after this long in the background.</span>
        <wl-seg label="Auto-lock" [options]="lockOptions" [value]="lockValue()" (valueChange)="setLock($event)" />
      </div>
    </section>

    <section class="wl-section">
      <div class="wl-section-head"><span class="wl-section-title">Sign-in</span></div>
      <div class="wl-menu-list">
        <button type="button" class="wl-menu" (click)="sheet.set('password')"><span class="wl-menu-main"><span class="wl-menu-title">Change password</span><span class="wl-menu-sub">Other devices are signed out</span></span></button>
        <button type="button" class="wl-menu" (click)="sheet.set('codes')"><span class="wl-menu-main"><span class="wl-menu-title">Backup codes</span><span class="wl-menu-sub">{{ codesLeft() === null ? '…' : codesLeft() + ' of 10 left' }}</span></span></button>
        <button type="button" class="wl-menu" (click)="sheet.set('totp')"><span class="wl-menu-main"><span class="wl-menu-title">Replace authenticator</span><span class="wl-menu-sub">New phone? Move your codes here</span></span></button>
      </div>
    </section>
    @if (error()) {
      <p class="wl-error-text" role="alert">{{ error() }}</p>
    }
  </div>

  <wl-sheet [open]="sheet() === 'password'" title="Change password" [footer]="false" (closed)="close()">
    <form class="wl-stack" (submit)="changePassword(); $event.preventDefault()">
      <div class="wl-field">
        <label for="sc-current">Current password</label>
        <div class="wl-field-box"><input id="sc-current" type="password" autocomplete="current-password" [value]="current()" (input)="current.set(val($event))" /></div>
      </div>
      <wl-password-fields prefix="sc" label="New password" [(password)]="next" [(confirm)]="nextConfirm" />
      @if (sheetError()) {
        <p class="wl-error-text" role="alert">{{ sheetError() }}</p>
      }
      <button type="submit" class="wl-btn wl-btn-primary wl-btn-block" [disabled]="busy() || !current() || !passwordOk(next(), nextConfirm())">Change password</button>
    </form>
  </wl-sheet>

  <wl-sheet [open]="sheet() === 'codes'" title="Backup codes" [footer]="false" (closed)="close()">
    @if (newCodes(); as list) {
      <p class="wl-muted">Your old codes no longer work. Save these new ones.</p>
      <wl-backup-codes [codes]="list" />
      <button type="button" class="wl-btn wl-btn-primary wl-btn-block" (click)="close()">Done</button>
    } @else {
      <form class="wl-stack" (submit)="regenerate(); $event.preventDefault()">
        <p class="wl-muted">You have {{ codesLeft() }} unused codes. Making new ones cancels all old codes.</p>
        <div class="wl-field">
          <label for="sc-codes-pw">Password</label>
          <div class="wl-field-box"><input id="sc-codes-pw" type="password" autocomplete="current-password" [value]="current()" (input)="current.set(val($event))" /></div>
        </div>
        @if (sheetError()) {
          <p class="wl-error-text" role="alert">{{ sheetError() }}</p>
        }
        <button type="submit" class="wl-btn wl-btn-primary wl-btn-block" [disabled]="busy() || !current()">Make new codes</button>
      </form>
    }
  </wl-sheet>

  <wl-sheet [open]="sheet() === 'totp'" title="Replace authenticator" [footer]="false" (closed)="close()">
    @if (newCodes(); as list) {
      <p class="wl-muted">Your new authenticator is set. Your backup codes changed too. Save these.</p>
      <wl-backup-codes [codes]="list" />
      <button type="button" class="wl-btn wl-btn-primary wl-btn-block" (click)="close()">Done</button>
    } @else if (totp(); as t) {
      <wl-totp-setup [start]="t" (done)="totpDone($event)" />
    } @else {
      <form class="wl-stack" (submit)="startTotp(); $event.preventDefault()">
        <p class="wl-muted">The old authenticator keeps working until you confirm a code from the new one.</p>
        <div class="wl-field">
          <label for="sc-totp-pw">Password</label>
          <div class="wl-field-box"><input id="sc-totp-pw" type="password" autocomplete="current-password" [value]="current()" (input)="current.set(val($event))" /></div>
        </div>
        @if (sheetError()) {
          <p class="wl-error-text" role="alert">{{ sheetError() }}</p>
        }
        <button type="submit" class="wl-btn wl-btn-primary wl-btn-block" [disabled]="busy() || !current()">Continue</button>
      </form>
    }
  </wl-sheet>

  <wl-dialog [open]="confirmOthers()" title="Sign out other devices?" confirmLabel="Sign out" [destructive]="true" [busy]="busy()" (confirmed)="revokeOthers()" (cancelled)="confirmOthers.set(false)">
    Every device except this one has to sign in again.
  </wl-dialog>`,
})
export class SecurityPage implements OnInit {
  private readonly api = inject(Api);
  private readonly toasts = inject(Toasts);
  private readonly lock = inject(AppLock);
  readonly passwordOk = passwordOk;
  readonly lockOptions = LOCK_OPTIONS;
  readonly sessions = signal<SessionInfo[]>([]);
  readonly codesLeft = signal<number | null>(null);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  readonly sheetError = signal<string | null>(null);
  readonly sheet = signal<'password' | 'codes' | 'totp' | null>(null);
  readonly confirmOthers = signal(false);
  readonly current = signal('');
  readonly next = signal('');
  readonly nextConfirm = signal('');
  readonly newCodes = signal<string[] | null>(null);
  readonly totp = signal<TotpStart | null>(null);

  ngOnInit(): void {
    void this.load();
  }

  lockValue(): string {
    const m = this.lock.minutes();
    return LOCK_OPTIONS.some((o) => o.value === String(m)) ? String(m) : '5';
  }

  setLock(v: string): void {
    this.lock.minutes.set(Number(v));
  }

  val(e: Event): string {
    return (e.target as HTMLInputElement).value;
  }

  async load(): Promise<void> {
    try {
      const r = await this.api.get<{ sessions: SessionInfo[]; backupCodesLeft: number }>('/auth/security');
      this.sessions.set(r.sessions);
      this.codesLeft.set(r.backupCodesLeft);
    } catch (e) {
      this.error.set(errorText(e));
    }
  }

  close(): void {
    this.sheet.set(null);
    this.current.set('');
    this.next.set('');
    this.nextConfirm.set('');
    this.newCodes.set(null);
    this.totp.set(null);
    this.sheetError.set(null);
  }

  private async run(fn: () => Promise<void>, inSheet = true): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    (inSheet ? this.sheetError : this.error).set(null);
    try {
      await fn();
    } catch (e) {
      (inSheet ? this.sheetError : this.error).set(errorText(e));
    } finally {
      this.busy.set(false);
    }
  }

  changePassword(): Promise<void> {
    return this.run(async () => {
      await this.api.post('/auth/password', { current: this.current(), next: this.next() });
      this.close();
      this.toasts.show('Password changed');
      await this.load();
    });
  }

  regenerate(): Promise<void> {
    return this.run(async () => {
      const r = await this.api.post<{ backupCodes: string[] }>('/auth/backup-codes', { password: this.current() });
      this.newCodes.set(r.backupCodes);
      this.current.set('');
      await this.load();
    });
  }

  startTotp(): Promise<void> {
    return this.run(async () => {
      this.totp.set(await this.api.post<TotpStart>('/auth/totp/start', { password: this.current() }));
      this.current.set('');
    });
  }

  totpDone(codes: string[]): void {
    this.totp.set(null);
    this.newCodes.set(codes);
    this.toasts.show('Authenticator replaced');
    void this.load();
  }

  revoke(s: SessionInfo): Promise<void> {
    return this.run(async () => {
      await this.api.delete(`/auth/sessions/${s.id}`);
      this.toasts.show(`${s.device} signed out`);
      await this.load();
    }, false);
  }

  revokeOthers(): Promise<void> {
    return this.run(async () => {
      const r = await this.api.post<{ revoked: number }>('/auth/sessions/revoke-others');
      this.confirmOthers.set(false);
      this.toasts.show(r.revoked === 1 ? '1 device signed out' : `${r.revoked} devices signed out`);
      await this.load();
    }, false);
  }
}
