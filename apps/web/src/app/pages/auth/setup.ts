import { ChangeDetectionStrategy, Component, inject, signal, type OnInit } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Api, errorText } from '../../core/api';
import { Session } from '../../core/session';
import { WlEmpty, WlSteps } from '../../ui/ui';
import { passwordOk, WlPasswordFields } from './password-fields';

/** First run: the setup token creates the household and its Owner (FR-HHD-1). */
@Component({
  selector: 'wl-setup-page',
  imports: [RouterLink, WlEmpty, WlSteps, WlPasswordFields],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div class="wl-auth">
    @if (open() === false) {
      <div class="wl-page wl-page-narrow">
        <wl-empty icon="lock" title="Wallet is already set up" body="Sign in, or ask the Owner for an invite link.">
          <a class="wl-btn wl-btn-primary" routerLink="/signin">Go to sign in</a>
        </wl-empty>
      </div>
    } @else {
      <form class="wl-page wl-page-narrow wl-stack-lg" (submit)="submit(); $event.preventDefault()">
        <wl-steps [step]="1" [total]="2" />
        <div class="wl-stack">
          <h1 class="wl-auth-brand">Set up Wallet</h1>
          <p class="wl-muted">You become the Owner. You can invite one more person later.</p>
        </div>
        <div class="wl-field">
          <label for="su-token">Setup token</label>
          <div class="wl-field-box"><input id="su-token" autocomplete="off" spellcheck="false" [value]="token()" (input)="token.set(val($event))" /></div>
          <span class="wl-field-help">The SETUP_TOKEN value from the server settings.</span>
        </div>
        <div class="wl-field">
          <label for="su-household">Household name</label>
          <div class="wl-field-box"><input id="su-household" maxlength="60" placeholder="Home" [value]="householdName()" (input)="householdName.set(val($event))" /></div>
        </div>
        <div class="wl-field">
          <label for="su-name">Your name</label>
          <div class="wl-field-box"><input id="su-name" autocomplete="name" maxlength="60" [value]="name()" (input)="name.set(val($event))" /></div>
        </div>
        <div class="wl-field">
          <label for="su-email">Email</label>
          <div class="wl-field-box"><input id="su-email" type="email" autocomplete="username" [value]="email()" (input)="email.set(val($event))" /></div>
          <span class="wl-field-help">Used only to sign in. Wallet sends no email.</span>
        </div>
        <wl-password-fields prefix="su" [(password)]="password" [(confirm)]="confirm" />
        @if (error()) {
          <p class="wl-error-text" role="alert">{{ error() }}</p>
        }
        <button type="submit" class="wl-btn wl-btn-primary wl-btn-block" [disabled]="busy() || !valid()">{{ busy() ? 'Creating…' : 'Create household' }}</button>
        <a class="wl-btn wl-btn-ghost wl-btn-block" routerLink="/signin">I already have an account</a>
      </form>
    }
  </div>`,
})
export class SetupPage implements OnInit {
  private readonly api = inject(Api);
  private readonly session = inject(Session);
  private readonly router = inject(Router);
  readonly open = signal<boolean | null>(null);
  readonly token = signal('');
  readonly householdName = signal('');
  readonly name = signal('');
  readonly email = signal('');
  readonly password = signal('');
  readonly confirm = signal('');
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);

  ngOnInit(): void {
    this.api.get<{ open: boolean }>('/auth/setup').then((r) => this.open.set(r.open), () => this.open.set(true));
  }

  val(e: Event): string {
    return (e.target as HTMLInputElement).value;
  }

  valid(): boolean {
    return !!this.token().trim() && !!this.householdName().trim() && !!this.name().trim() && this.email().includes('@') && passwordOk(this.password(), this.confirm());
  }

  async submit(): Promise<void> {
    if (this.busy() || !this.valid()) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.api.post('/auth/setup', { token: this.token().trim(), householdName: this.householdName().trim(), name: this.name().trim(), email: this.email().trim(), password: this.password() });
      await this.session.refresh();
      await this.router.navigateByUrl('/enroll');
    } catch (e) {
      this.error.set(errorText(e));
    } finally {
      this.busy.set(false);
    }
  }
}
