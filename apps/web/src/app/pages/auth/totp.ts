import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { Api, errorText } from '../../core/api';
import { Toasts } from '../../core/ui-state';
import { TrustSvgPipe, WlOtp } from '../../ui/ui';

export interface TotpStart {
  secret: string;
  otpauthUrl: string;
  qrSvg: string;
}

/** Scan the QR code (or type the key), then confirm with a code. Emits the new backup codes. */
@Component({
  selector: 'wl-totp-setup',
  imports: [TrustSvgPipe, WlOtp],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div class="wl-stack-lg">
    <ol class="wl-steps-list wl-stack">
      <li>Open an authenticator app on your phone (Google Authenticator, Microsoft Authenticator, 2FAS, or similar).</li>
      <li>Add an account and scan this code.</li>
    </ol>
    <div class="wl-qr" [innerHTML]="start().qrSvg | trustSvg" role="img" aria-label="QR code for your authenticator app"></div>
    <div class="wl-stack">
      <span class="wl-label">Can't scan? Type this key</span>
      <div class="wl-row-between wl-card">
        <span class="wl-mono wl-grow wl-break">{{ grouped() }}</span>
        <button type="button" class="wl-btn" (click)="copy()">Copy</button>
      </div>
      <a class="wl-btn wl-btn-ghost" [href]="start().otpauthUrl">Open in an authenticator app on this phone</a>
    </div>
    <form class="wl-stack" (submit)="confirm(); $event.preventDefault()">
      <wl-otp label="Code from the app" [value]="code()" (valueChange)="code.set($event)" [error]="error()" (complete)="confirm()" />
      <button type="submit" class="wl-btn wl-btn-primary wl-btn-block" [disabled]="busy() || code().length !== 6">{{ busy() ? 'Checking…' : 'Confirm' }}</button>
    </form>
  </div>`,
})
export class WlTotpSetup {
  private readonly api = inject(Api);
  private readonly toasts = inject(Toasts);
  readonly start = input.required<TotpStart>();
  readonly done = output<string[]>();
  readonly code = signal('');
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  readonly grouped = computed(() => this.start().secret.replace(/(.{4})/g, '$1 ').trim());

  async copy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.start().secret);
      this.toasts.show('Key copied');
    } catch {
      this.toasts.error('Could not copy. Select the key and copy it by hand.');
    }
  }

  async confirm(): Promise<void> {
    if (this.busy() || this.code().length !== 6) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      const r = await this.api.post<{ backupCodes: string[] }>('/auth/totp/confirm', { code: this.code() });
      this.done.emit(r.backupCodes);
    } catch (e) {
      this.error.set(errorText(e));
      this.code.set('');
    } finally {
      this.busy.set(false);
    }
  }
}

/** The 10 one-time backup codes, with copy and download (FR-SEC-4). */
@Component({
  selector: 'wl-backup-codes',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div class="wl-stack">
    <div class="wl-codes" aria-label="Backup codes">
      @for (c of codes(); track c) {
        <span class="wl-mono">{{ c }}</span>
      }
    </div>
    <div class="wl-grid-2">
      <button type="button" class="wl-btn" (click)="copy()">Copy</button>
      <button type="button" class="wl-btn" (click)="download()">Download .txt</button>
    </div>
  </div>`,
})
export class WlBackupCodes {
  private readonly toasts = inject(Toasts);
  readonly codes = input.required<string[]>();

  private text(): string {
    return ['Wallet backup codes', 'Each code works once. Keep them somewhere safe, away from your phone.', '', ...this.codes(), ''].join('\n');
  }

  async copy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.text());
      this.toasts.show('Codes copied');
    } catch {
      this.toasts.error('Could not copy. Download them instead.');
    }
  }

  download(): void {
    const url = URL.createObjectURL(new Blob([this.text()], { type: 'text/plain' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'wallet-backup-codes.txt';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
