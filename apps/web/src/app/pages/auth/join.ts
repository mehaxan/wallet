import { ChangeDetectionStrategy, Component, inject, input, signal, type OnInit } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Api, errorText } from '../../core/api';
import { Session } from '../../core/session';
import { Store } from '../../core/store';
import { WlEmpty, WlSteps } from '../../ui/ui';
import { passwordOk, WlPasswordFields } from './password-fields';

interface InviteDescription {
  valid: boolean;
  reason?: string | null;
  kind?: 'invite' | 'reset';
  role?: 'owner' | 'member';
  householdName?: string;
  expiresAt?: string;
  forName?: string | null;
  forEmail?: string | null;
}

/** One-time links: join the household, or set a new password after a reset (FR-HHD-1, FR-SEC-5). */
@Component({
  selector: 'wl-join-page',
  imports: [RouterLink, WlEmpty, WlSteps, WlPasswordFields],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div class="wl-auth">
    @if (!info()) {
      <p class="wl-muted wl-page">Checking the link…</p>
    } @else if (!info()!.valid) {
      <div class="wl-page wl-page-narrow">
        <wl-empty icon="link" title="This link does not work" [body]="info()!.reason || 'It may be used, expired or revoked. Ask the Owner for a new one.'">
          <a class="wl-btn wl-btn-primary" routerLink="/signin">Go to sign in</a>
        </wl-empty>
      </div>
    } @else {
      <form class="wl-page wl-page-narrow wl-stack-lg" (submit)="submit(); $event.preventDefault()">
        <wl-steps [step]="1" [total]="2" />
        <div class="wl-stack">
          @if (isReset()) {
            <h1 class="wl-auth-brand">Set a new password</h1>
            <p class="wl-muted">For {{ info()!.forName || 'your account' }}{{ info()!.forEmail ? ' (' + info()!.forEmail + ')' : '' }} in {{ info()!.householdName }}. You will add your authenticator again next.</p>
          } @else {
            <h1 class="wl-auth-brand">Join {{ info()!.householdName }}</h1>
            <p class="wl-muted">You were invited as {{ info()!.role === 'owner' ? 'an Owner' : 'a Member' }}. Everything in the household is shared.</p>
          }
        </div>
        @if (!isReset()) {
          <div class="wl-field">
            <label for="jn-name">Your name</label>
            <div class="wl-field-box"><input id="jn-name" autocomplete="name" maxlength="60" [value]="name()" (input)="name.set(val($event))" /></div>
          </div>
          <div class="wl-field">
            <label for="jn-email">Email</label>
            <div class="wl-field-box"><input id="jn-email" type="email" autocomplete="username" [value]="email()" (input)="email.set(val($event))" /></div>
            <span class="wl-field-help">Used only to sign in.</span>
          </div>
        }
        <wl-password-fields prefix="jn" [label]="isReset() ? 'New password' : 'Password'" [(password)]="password" [(confirm)]="confirm" />
        @if (error()) {
          <p class="wl-error-text" role="alert">{{ error() }}</p>
        }
        <button type="submit" class="wl-btn wl-btn-primary wl-btn-block" [disabled]="busy() || !valid()">{{ busy() ? 'Saving…' : 'Continue' }}</button>
      </form>
    }
  </div>`,
})
export class JoinPage implements OnInit {
  private readonly api = inject(Api);
  private readonly session = inject(Session);
  private readonly store = inject(Store);
  private readonly router = inject(Router);
  readonly token = input.required<string>();
  readonly info = signal<InviteDescription | null>(null);
  readonly name = signal('');
  readonly email = signal('');
  readonly password = signal('');
  readonly confirm = signal('');
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);

  ngOnInit(): void {
    this.api.get<InviteDescription>(`/join/${encodeURIComponent(this.token())}`).then(
      (r) => this.info.set(r),
      (e) => this.info.set({ valid: false, reason: errorText(e) }),
    );
  }

  isReset(): boolean {
    return this.info()?.kind === 'reset';
  }

  val(e: Event): string {
    return (e.target as HTMLInputElement).value;
  }

  valid(): boolean {
    if (!passwordOk(this.password(), this.confirm())) return false;
    return this.isReset() || (!!this.name().trim() && this.email().includes('@'));
  }

  async submit(): Promise<void> {
    if (this.busy() || !this.valid()) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      // Someone else may have been signed in on this device: drop their local data first.
      const prev = this.session.me();
      if (prev) await this.store.wipe(prev.user.id);
      const body = this.isReset() ? { password: this.password() } : { name: this.name().trim(), email: this.email().trim(), password: this.password() };
      await this.api.post(`/join/${encodeURIComponent(this.token())}`, body);
      await this.session.refresh();
      await this.router.navigateByUrl('/enroll');
    } catch (e) {
      this.error.set(errorText(e));
    } finally {
      this.busy.set(false);
    }
  }
}
