import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { ACCOUNT_TYPE_LABELS, isLiability, MONEY_ACCOUNT_TYPES, parseTaka, todayLocal, type AccountType } from '@wallet/shared';
import { errorText, uuid } from '../core/api';
import { Session } from '../core/session';
import { Store } from '../core/store';
import { Toasts } from '../core/ui-state';
import { TakaPipe, WlBanner, WlEmpty, WlIcon, WlSteps } from '../ui/ui';
import { WEEKDAYS } from './settings/family';

/** First-run wizard for the Owner: household, accounts, categories (FR-ONB-1). */
@Component({
  selector: 'wl-welcome-page',
  imports: [TakaPipe, WlBanner, WlEmpty, WlIcon, WlSteps],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div class="wl-auth">
    <div class="wl-page wl-page-narrow wl-stack-lg">
      @if (!session.isOwner) {
        <wl-empty icon="users" title="The Owner is still setting up" body="Once the household's accounts are added, Wallet opens here.">
          <button type="button" class="wl-btn wl-btn-primary" [disabled]="busy()" (click)="refresh()">Refresh</button>
          <button type="button" class="wl-btn wl-btn-ghost" (click)="signOut()">Sign out</button>
        </wl-empty>
      } @else {
        <wl-steps [step]="step()" [total]="3" />
        @switch (step()) {
          @case (1) {
            <form class="wl-stack-lg" (submit)="saveHousehold(); $event.preventDefault()">
              <div class="wl-stack">
                <h1 class="wl-auth-brand">Your household</h1>
                <p class="wl-muted">Budgets and reports follow your month. You can change this later.</p>
              </div>
              <div class="wl-field">
                <label for="wc-name">Household name</label>
                <div class="wl-field-box"><input id="wc-name" maxlength="60" [value]="name()" (input)="name.set(val($event))" /></div>
              </div>
              <div class="wl-field">
                <label for="wc-month">Month starts on day</label>
                <div class="wl-field-box">
                  <select id="wc-month" class="wl-native" [value]="monthStart()" (change)="monthStart.set(num($event))">
                    @for (d of days; track d) {
                      <option [value]="d" [selected]="d === monthStart()">{{ d }}</option>
                    }
                  </select>
                </div>
                <span class="wl-field-help">Pick your salary day if your month runs from one salary to the next.</span>
              </div>
              <div class="wl-field">
                <label for="wc-week">Week starts on</label>
                <div class="wl-field-box">
                  <select id="wc-week" class="wl-native" (change)="weekStart.set(num($event))">
                    @for (w of weekdays; track w.value) {
                      <option [value]="w.value" [selected]="w.value === weekStart()">{{ w.label }}</option>
                    }
                  </select>
                </div>
              </div>
              @if (error()) {
                <p class="wl-error-text" role="alert">{{ error() }}</p>
              }
              <button type="submit" class="wl-btn wl-btn-primary wl-btn-block" [disabled]="busy() || !name().trim()">Next</button>
            </form>
          }
          @case (2) {
            <div class="wl-stack">
              <h1 class="wl-auth-brand">Where your money is</h1>
              <p class="wl-muted">Add cash, bank accounts, bKash or Nagad, cards and savings. Enter what each holds today.</p>
            </div>
            @if (store.accounts().length) {
              <div class="wl-list">
                @for (a of store.accounts(); track a.id) {
                  <div class="wl-prow">
                    <span class="wl-menu-icon"><wl-icon [name]="iconFor(a.type)" /></span>
                    <span class="wl-prow-main"><span class="wl-prow-name">{{ a.name }}</span><span class="wl-prow-meta">{{ labels[a.type] }}</span></span>
                    <span class="wl-amount wl-amount-md">{{ store.balances().get(a.id) ?? a.openingBalance | taka }}</span>
                  </div>
                }
              </div>
            }
            <form class="wl-stack wl-card" (submit)="addAccount(); $event.preventDefault()">
              <span class="wl-card-label">Add an account</span>
              <div class="wl-field">
                <label for="wc-acct-name">Name</label>
                <div class="wl-field-box"><input id="wc-acct-name" maxlength="40" placeholder="Cash in hand" [value]="acctName()" (input)="acctName.set(val($event))" /></div>
              </div>
              <div class="wl-field">
                <label for="wc-acct-type">Type</label>
                <div class="wl-field-box">
                  <select id="wc-acct-type" class="wl-native" (change)="acctType.set(str($event))">
                    @for (t of types; track t) {
                      <option [value]="t" [selected]="t === acctType()">{{ labels[t] }}</option>
                    }
                  </select>
                </div>
              </div>
              <div class="wl-field wl-field-amount" [class.wl-field-error]="balanceBad()">
                <label for="wc-acct-bal">{{ liability() ? 'Amount owed today' : 'Balance today' }}</label>
                <div class="wl-field-box"><span class="wl-field-prefix">৳</span><input id="wc-acct-bal" inputmode="decimal" placeholder="0" [value]="acctBalance()" (input)="acctBalance.set(val($event))" /></div>
                @if (balanceBad()) {
                  <span class="wl-field-help">Enter an amount like 1250 or 1250.50.</span>
                }
              </div>
              @if (error()) {
                <p class="wl-error-text" role="alert">{{ error() }}</p>
              }
              <button type="submit" class="wl-btn wl-btn-block" [disabled]="busy() || !acctName().trim() || balanceBad()"><wl-icon name="plus" [size]="18" /> Add account</button>
            </form>
            <div class="wl-grid-2">
              <button type="button" class="wl-btn" (click)="step.set(1)">Back</button>
              <button type="button" class="wl-btn wl-btn-primary" [disabled]="!store.accounts().length" (click)="step.set(3)">Next</button>
            </div>
          }
          @case (3) {
            <div class="wl-stack">
              <h1 class="wl-auth-brand">Categories</h1>
              <p class="wl-muted">Wallet starts with these. Rename, add or merge them any time in More › Categories.</p>
            </div>
            @for (g of groups(); track g.id) {
              <section class="wl-section">
                <div class="wl-section-head"><span class="wl-section-title">{{ g.name }}{{ g.kind === 'income' ? ' · income' : '' }}</span></div>
                <p class="wl-caption">{{ g.children.length ? g.children.join(', ') : 'No sub-categories' }}</p>
              </section>
            }
            @if (error()) {
              <wl-banner tone="danger" icon="alert">{{ error() }}</wl-banner>
            }
            <div class="wl-grid-2">
              <button type="button" class="wl-btn" (click)="step.set(2)">Back</button>
              <button type="button" class="wl-btn wl-btn-primary" [disabled]="busy()" (click)="finish()">{{ busy() ? 'Finishing…' : 'Start using Wallet' }}</button>
            </div>
          }
        }
      }
    </div>
  </div>`,
})
export class WelcomePage {
  readonly session = inject(Session);
  readonly store = inject(Store);
  private readonly router = inject(Router);
  private readonly toasts = inject(Toasts);
  readonly days = Array.from({ length: 28 }, (_, i) => i + 1);
  readonly weekdays = WEEKDAYS;
  readonly types = MONEY_ACCOUNT_TYPES;
  readonly labels = ACCOUNT_TYPE_LABELS;
  readonly step = signal(1);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  readonly name = signal('');
  readonly monthStart = signal(1);
  readonly weekStart = signal(6);
  readonly acctName = signal('');
  readonly acctType = signal<string>('cash');
  readonly acctBalance = signal('');
  readonly liability = computed(() => isLiability(this.acctType() as AccountType));
  readonly balanceBad = computed(() => this.acctBalance().trim() !== '' && parseTaka(this.acctBalance()) === null);
  readonly groups = computed(() => {
    const cats = this.store.categories();
    return cats.filter((c) => !c.parentId).map((g) => ({ id: g.id, name: g.name, kind: g.kind, children: cats.filter((c) => c.parentId === g.id).map((c) => c.name) }));
  });
  private filled = false;

  constructor() {
    effect(() => {
      const me = this.session.me();
      if (me) void this.store.start(me.user.id);
    });
    effect(() => {
      const h = this.store.household();
      if (h && !this.filled) {
        this.filled = true;
        this.name.set(h.name);
        this.monthStart.set(Math.min(h.monthStartDay, 28));
        this.weekStart.set(h.weekStartDay);
      }
    });
  }

  val(e: Event): string {
    return (e.target as HTMLInputElement).value;
  }

  str(e: Event): string {
    return (e.target as HTMLSelectElement).value;
  }

  num(e: Event): number {
    return Number((e.target as HTMLSelectElement).value);
  }

  iconFor(t: AccountType): string {
    return ({ cash: 'cash', bank: 'bank', mobile_wallet: 'phone', debit_card: 'card', credit_card: 'card', savings: 'savings', loan: 'handshake' } as const)[t];
  }

  private async run(fn: () => Promise<void>): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      await fn();
    } catch (e) {
      this.error.set(errorText(e));
    } finally {
      this.busy.set(false);
    }
  }

  saveHousehold(): Promise<void> {
    return this.run(async () => {
      await this.store.mutate((api) => api.patch('/household', { name: this.name().trim(), monthStartDay: this.monthStart(), weekStartDay: this.weekStart() }));
      this.step.set(2);
    });
  }

  addAccount(): Promise<void> {
    return this.run(async () => {
      const amount = parseTaka(this.acctBalance() || '0') ?? 0;
      const type = this.acctType() as AccountType;
      // A credit card balance is what is owed, so it is stored negative.
      const openingBalance = isLiability(type) ? -Math.abs(amount) : amount;
      await this.store.mutate((api) => api.post('/accounts', { id: uuid(), name: this.acctName().trim(), type, openingBalance, openingDate: todayLocal(), sortOrder: this.store.accounts().length }));
      this.toasts.show(`${this.acctName().trim()} added`);
      this.acctName.set('');
      this.acctBalance.set('');
    });
  }

  finish(): Promise<void> {
    return this.run(async () => {
      await this.store.mutate((api) => api.post('/household/setup-complete'));
      await this.session.refresh();
      await this.router.navigateByUrl('/');
    });
  }

  refresh(): Promise<void> {
    return this.run(async () => {
      await this.session.refresh();
      if (this.session.me()?.household?.setupCompleted) await this.router.navigateByUrl('/');
    });
  }

  async signOut(): Promise<void> {
    const id = this.session.me()?.user.id;
    await this.session.signOut();
    if (id) await this.store.wipe(id);
    await this.router.navigateByUrl('/signin');
  }
}
