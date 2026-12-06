import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ACCOUNT_TYPE_LABELS, formatDay, isLiability, loanTotals, MONEY_ACCOUNT_TYPES, parseTaka, poishaToInput, todayLocal, type Account, type AccountType } from '@wallet/shared';
import { errorText, uuid } from '../core/api';
import { Store } from '../core/store';
import { Toasts } from '../core/ui-state';
import { TakaPipe, WlAppBar, WlEmpty, WlIcon, WlSheet, WlSwitch } from '../ui/ui';

const TYPE_ICON: Record<AccountType, string> = { cash: 'cash', bank: 'bank', mobile_wallet: 'phone', debit_card: 'card', credit_card: 'card', savings: 'savings', loan: 'handshake' };

/** Accounts with balances and net worth (FR-ACC-1, FR-ACC-2). */
@Component({
  selector: 'wl-accounts-page',
  imports: [WlAppBar, WlSheet, WlSwitch, WlEmpty, WlIcon, TakaPipe, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<wl-appbar title="Accounts" [back]="true">
    <button type="button" class="wl-iconbtn" aria-label="Add account" (click)="openNew()"><wl-icon name="plus" [size]="22" /></button>
  </wl-appbar>
  <div class="wl-page">
    <div class="wl-card">
      <span class="wl-card-label">Net worth</span>
      <span class="wl-amount wl-amount-lg">{{ netWorth() | taka }}</span>
      <span class="wl-card-delta">What you have and are owed, minus card balances and loans you owe.</span>
    </div>

    @for (g of groups(); track g.type) {
      <section class="wl-section">
        <div class="wl-section-head"><span class="wl-section-title">{{ g.label }}</span></div>
        <div class="wl-menu-list">
          @for (a of g.accounts; track a.id) {
            <div class="wl-menu">
              <span class="wl-menu-icon"><wl-icon [name]="icon(a.type)" /></span>
              <button type="button" class="wl-menu-main" style="background: none; border: 0; padding: 0; text-align: left; color: inherit; font: inherit; cursor: pointer" (click)="openEdit(a)">
                <span class="wl-menu-title">{{ a.name }}</span>
                <span class="wl-menu-sub">{{ owed(a) ? 'Owed' : 'Balance' }} · since {{ day(a.openingDate) }}</span>
              </button>
              <span class="wl-amount" [class.wl-amount-expense]="owed(a)">{{ shown(a) | taka }}</span>
              @if (a.type === 'cash') {
                <a class="wl-btn" [routerLink]="['/accounts', a.id, 'count']">Count</a>
              }
            </div>
          }
        </div>
      </section>
    } @empty {
      <wl-empty icon="wallet" title="No accounts yet" body="Add the places money lives: cash, a bank account, bKash or Nagad, cards, savings.">
        <button type="button" class="wl-btn wl-btn-primary" (click)="openNew()">Add account</button>
      </wl-empty>
    }

    @if (store.loans().length) {
      <section class="wl-section">
        <div class="wl-section-head"><span class="wl-section-title">Loans and dues</span></div>
        <div class="wl-menu-list">
          <a class="wl-menu" routerLink="/loans">
            <span class="wl-menu-icon"><wl-icon name="handshake" /></span>
            <span class="wl-menu-main">
              <span class="wl-menu-title">Loans</span>
              <span class="wl-menu-sub">Owed to you {{ loanSum().owedToYou | taka }} · you owe {{ loanSum().youOwe | taka }}</span>
            </span>
            <span class="wl-amount">{{ loanSum().net | taka }}</span>
          </a>
        </div>
      </section>
    }

    @if (archived().length) {
      <button type="button" class="wl-btn wl-btn-ghost wl-more-toggle" [attr.aria-expanded]="showArchived()" (click)="showArchived.set(!showArchived())">Archived ({{ archived().length }})</button>
      @if (showArchived()) {
        <div class="wl-menu-list">
          @for (a of archived(); track a.id) {
            <button type="button" class="wl-menu" (click)="openEdit(a)">
              <span class="wl-menu-main"><span class="wl-menu-title">{{ a.name }}</span><span class="wl-menu-sub">{{ typeLabel(a.type) }}</span></span>
              <span class="wl-amount">{{ shown(a) | taka }}</span>
            </button>
          }
        </div>
      }
    }
  </div>

  <wl-sheet [open]="editing()" [title]="editId() ? 'Edit account' : 'New account'" (closed)="editing.set(false)">
    <div class="wl-field">
      <label for="a-name">Name</label>
      <div class="wl-field-box"><input #an id="a-name" maxlength="40" placeholder="Cash" [value]="name()" (input)="name.set(an.value)" /></div>
    </div>
    <div class="wl-field">
      <label for="a-type">Type</label>
      <div class="wl-field-box">
        <select #at id="a-type" class="wl-native" (change)="setType(at.value)">
          @for (t of types; track t) {
            <option [value]="t" [selected]="t === type()">{{ typeLabel(t) }}</option>
          }
        </select>
      </div>
    </div>
    <div class="wl-grid-2">
      <div class="wl-field wl-field-amount">
        <label for="a-open">{{ liability() ? 'Owed at start' : 'Balance at start' }}</label>
        <div class="wl-field-box"><span class="wl-field-prefix">৳</span><input #ao id="a-open" inputmode="decimal" placeholder="0" [value]="opening()" (input)="opening.set(ao.value)" /></div>
      </div>
      <div class="wl-field">
        <label for="a-date">On</label>
        <div class="wl-field-box"><input #ad id="a-date" type="date" [max]="today" [value]="openingDate()" (change)="ad.value && openingDate.set(ad.value)" /></div>
      </div>
    </div>
    <p class="wl-caption">Entries before this date don't change the balance.</p>
    @if (editId()) {
      <div class="wl-row-between">
        <div><div class="wl-menu-title">Archived</div><div class="wl-caption">Hidden from pickers. History stays.</div></div>
        <wl-switch label="Archived" [checked]="archivedFlag()" (checkedChange)="archivedFlag.set($event)" />
      </div>
    }
    @if (error()) {
      <p class="wl-error-text" role="alert">{{ error() }}</p>
    }
    <button foot type="button" class="wl-btn wl-btn-primary wl-btn-block" [disabled]="saving()" (click)="save()">Save</button>
  </wl-sheet>`,
})
export class AccountsPage {
  readonly store = inject(Store);
  private readonly toasts = inject(Toasts);
  readonly types = MONEY_ACCOUNT_TYPES;
  readonly today = todayLocal();

  readonly editing = signal(false);
  readonly editId = signal<string | null>(null);
  readonly name = signal('');
  readonly type = signal<AccountType>('cash');
  readonly opening = signal('');
  readonly openingDate = signal(this.today);
  readonly archivedFlag = signal(false);
  readonly error = signal<string | null>(null);
  readonly saving = signal(false);
  readonly showArchived = signal(false);

  readonly liability = computed(() => isLiability(this.type()));
  readonly groups = computed(() => MONEY_ACCOUNT_TYPES.map((t) => ({ type: t, label: ACCOUNT_TYPE_LABELS[t], accounts: this.store.accounts().filter((a) => a.type === t) })).filter((g) => g.accounts.length));
  readonly archived = computed(() => this.store.accountsAll().filter((a) => a.archived && a.type !== 'loan'));
  readonly netWorth = computed(() => this.store.accounts().reduce((s, a) => s + this.balance(a), 0));
  readonly loanSum = computed(() => loanTotals(this.store.loans().map((a) => this.balance(a))));

  balance(a: Account): number {
    return this.store.balances().get(a.id) ?? a.openingBalance;
  }

  owed(a: Account): boolean {
    return isLiability(a.type) && this.balance(a) < 0;
  }

  /** Card balances read as what is owed, without a minus sign. */
  shown(a: Account): number {
    const b = this.balance(a);
    return isLiability(a.type) ? Math.abs(b) : b;
  }

  icon(t: AccountType): string {
    return TYPE_ICON[t];
  }

  typeLabel(t: AccountType): string {
    return ACCOUNT_TYPE_LABELS[t];
  }

  day(d: string): string {
    return formatDay(d, Number(this.today.slice(0, 4)));
  }

  setType(v: string): void {
    this.type.set(v as AccountType);
  }

  openNew(): void {
    this.editId.set(null);
    this.name.set('');
    this.type.set('cash');
    this.opening.set('');
    this.openingDate.set(this.today);
    this.archivedFlag.set(false);
    this.error.set(null);
    this.editing.set(true);
  }

  openEdit(a: Account): void {
    this.editId.set(a.id);
    this.name.set(a.name);
    this.type.set(a.type);
    const ob = isLiability(a.type) ? -a.openingBalance : a.openingBalance;
    this.opening.set(ob ? poishaToInput(ob) : '');
    this.openingDate.set(a.openingDate);
    this.archivedFlag.set(a.archived);
    this.error.set(null);
    this.editing.set(true);
  }

  async save(): Promise<void> {
    const name = this.name().trim();
    if (!name) return void this.error.set('Give the account a name');
    const typed = this.opening().trim() ? parseTaka(this.opening()) : 0;
    if (typed === null) return void this.error.set('The starting amount is not valid');
    // A card's starting balance is what was owed: stored as negative.
    const openingBalance = this.liability() ? -Math.abs(typed) : typed;
    const body = { name, type: this.type(), openingBalance, openingDate: this.openingDate() };
    this.saving.set(true);
    try {
      const id = this.editId();
      if (id) await this.store.mutate((api) => api.patch(`/accounts/${id}`, { ...body, archived: this.archivedFlag() }));
      else await this.store.mutate((api) => api.post('/accounts', { id: uuid(), ...body, sortOrder: this.store.accountsAll().length }));
      this.editing.set(false);
      this.toasts.show(id ? 'Account saved' : `Added ${name}`);
    } catch (e) {
      this.error.set(errorText(e));
    } finally {
      this.saving.set(false);
    }
  }
}
