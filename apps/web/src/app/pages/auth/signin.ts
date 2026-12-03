import { ChangeDetectionStrategy, Component, inject, signal, type OnInit } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Api, errorText } from '../../core/api';
import { Session } from '../../core/session';
import { VERSION_INFO } from '../../version.generated';

/** Sign in with email and password; the second factor comes next (FR-SEC-1). */
@Component({
  selector: 'wl-signin-page',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div class="wl-auth">
    <form class="wl-page wl-page-narrow wl-stack-lg" (submit)="submit(); $event.preventDefault()">
      <div class="wl-stack">
        <h1 class="wl-auth-brand">Wallet</h1>
        <p class="wl-muted">Sign in to your household.</p>
      </div>
      <div class="wl-field">
        <label for="si-email">Email</label>
        <div class="wl-field-box"><input id="si-email" type="email" autocomplete="username" required [value]="email()" (input)="email.set(val($event))" /></div>
      </div>
      <div class="wl-field" [class.wl-field-error]="!!error()">
        <label for="si-password">Password</label>
        <div class="wl-field-box"><input id="si-password" type="password" autocomplete="current-password" required [value]="password()" (input)="password.set(val($event))" /></div>
        @if (error()) {
          <span class="wl-field-help" role="alert">{{ error() }}</span>
        }
      </div>
      <button type="submit" class="wl-btn wl-btn-primary wl-btn-block" [disabled]="busy() || !email() || !password()">{{ busy() ? 'Signing in…' : 'Sign in' }}</button>
      @if (setupOpen()) {
        <a class="wl-btn wl-btn-ghost wl-btn-block" routerLink="/setup">First time here? Set up Wallet</a>
      }
      <p class="wl-caption">Forgot your password? Ask the Owner for a reset link.</p>
      <p class="wl-caption wl-auth-foot">Wallet v{{ version }}</p>
    </form>
  </div>`,
})
export class SignInPage implements OnInit {
  private readonly api = inject(Api);
  private readonly session = inject(Session);
  private readonly router = inject(Router);
  readonly version = VERSION_INFO.version;
  readonly email = signal('');
  readonly password = signal('');
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  readonly setupOpen = signal(false);

  ngOnInit(): void {
    this.api.get<{ open: boolean }>('/auth/setup').then((r) => this.setupOpen.set(r.open), () => undefined);
  }

  val(e: Event): string {
    return (e.target as HTMLInputElement).value;
  }

  async submit(): Promise<void> {
    if (this.busy() || !this.email() || !this.password()) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.api.post<{ stage: string }>('/auth/login', { email: this.email().trim(), password: this.password() });
      await this.session.refresh();
      await this.router.navigateByUrl(this.session.home());
    } catch (e) {
      this.error.set(errorText(e));
      this.password.set('');
    } finally {
      this.busy.set(false);
    }
  }
}
