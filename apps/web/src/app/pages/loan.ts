import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { Router } from '@angular/router';
import {
  effectOn,
  formatDay,
  formatTaka,
  loanDirection,
  todayLocal,
  type Transaction,
} from '@wallet/shared';
import { Store } from '../core/store';
import { WlTxnRow } from '../ui/txn-row';
import { TakaPipe, WlAppBar, WlEmpty, WlIcon } from '../ui/ui';
import { WlLoanForm } from './loan-form';

interface HistoryRow {
  txn: Transaction;
  /** The loan's balance after this entry; null for entries before the loan's start date. */
  after: number | null;
}

/**
 * One loan or due (FR-ACC-5): what is owed, quick actions that open Add entry
 * prefilled, and every entry with the running balance.
 */
@Component({
  selector: 'wl-loan-page',
  imports: [WlAppBar, WlEmpty, WlIcon, WlTxnRow, TakaPipe, WlLoanForm],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `@if (loan(); as l) {
      <wl-appbar
        [title]="l.name"
        [subtitle]="l.archived ? 'Archived' : 'Loan or due'"
        [back]="true"
        fallback="/loans"
      >
        <button
          type="button"
          class="wl-iconbtn"
          aria-label="Edit loan"
          (click)="editing.set(true)"
        >
          <wl-icon name="edit" [size]="22" />
        </button>
      </wl-appbar>
      <div class="wl-page">
        <div class="wl-card">
          <span class="wl-card-label">{{
            direction() === 'owes_you'
              ? l.name + ' owes you'
              : direction() === 'you_owe'
                ? 'You owe ' + l.name
                : 'Settled'
          }}</span>
          <span
            class="wl-amount wl-amount-lg"
            [class.wl-amount-income]="direction() === 'owes_you'"
            [class.wl-amount-expense]="direction() === 'you_owe'"
            >{{ abs(balance()) | taka }}</span
          >
          @if (l.openingBalance) {
            <span class="wl-card-delta"
              >Started at {{ abs(l.openingBalance) | taka }}
              {{ l.openingBalance > 0 ? 'owed to you' : 'owed by you' }} on
              {{ day(l.openingDate) }}</span
            >
          }
        </div>

        <section class="wl-section">
          <div class="wl-section-head">
            <span class="wl-section-title">Record</span>
          </div>
          <div class="wl-menu-list">
            <button
              type="button"
              class="wl-menu"
              (click)="add({ type: 'transfer', to: l.id })"
            >
              <span class="wl-menu-icon"><wl-icon name="cash" /></span>
              <span class="wl-menu-main"
                ><span class="wl-menu-title">I gave money</span
                ><span class="wl-menu-sub"
                  >Lent to them, or paid them back</span
                ></span
              >
              <wl-icon name="chevronRight" cls="wl-menu-chev" />
            </button>
            <button
              type="button"
              class="wl-menu"
              (click)="add({ type: 'transfer', from: l.id })"
            >
              <span class="wl-menu-icon"><wl-icon name="wallet" /></span>
              <span class="wl-menu-main"
                ><span class="wl-menu-title">I got money</span
                ><span class="wl-menu-sub"
                  >Borrowed from them, or they paid you back</span
                ></span
              >
              <wl-icon name="chevronRight" cls="wl-menu-chev" />
            </button>
            <button
              type="button"
              class="wl-menu"
              (click)="add({ type: 'expense', from: l.id })"
            >
              <span class="wl-menu-icon"><wl-icon name="receipt" /></span>
              <span class="wl-menu-main"
                ><span class="wl-menu-title">On credit</span
                ><span class="wl-menu-sub"
                  >Bought on credit, or they paid for something for you</span
                ></span
              >
              <wl-icon name="chevronRight" cls="wl-menu-chev" />
            </button>
          </div>
        </section>

        @if (direction() !== 'settled') {
          <section class="wl-section">
            <div class="wl-section-head">
              <span class="wl-section-title">Close it</span>
            </div>
            <div class="wl-menu-list">
              <button type="button" class="wl-menu" (click)="settle()">
                <span class="wl-menu-icon"><wl-icon name="check" /></span>
                <span class="wl-menu-main">
                  <span class="wl-menu-title">Settle in full</span>
                  <span class="wl-menu-sub"
                    >{{
                      direction() === 'owes_you'
                        ? 'They paid back'
                        : 'You paid back'
                    }}
                    {{ abs(balance()) | taka }}</span
                  >
                </span>
                <wl-icon name="chevronRight" cls="wl-menu-chev" />
              </button>
              <button type="button" class="wl-menu" (click)="writeOff()">
                <span class="wl-menu-icon"><wl-icon name="gift" /></span>
                <span class="wl-menu-main">
                  <span class="wl-menu-title">{{
                    direction() === 'owes_you' ? 'Write off' : 'Forgiven'
                  }}</span>
                  <span class="wl-menu-sub">{{
                    direction() === 'owes_you'
                      ? 'You won’t get it back: counts as spending'
                      : 'They don’t want it back: counts as income'
                  }}</span>
                </span>
                <wl-icon name="chevronRight" cls="wl-menu-chev" />
              </button>
            </div>
          </section>
        }

        <section class="wl-section">
          <div class="wl-section-head">
            <span class="wl-section-title">History</span>
          </div>
          @if (history().length) {
            <div class="wl-list">
              @for (r of history(); track r.txn.id) {
                <wl-txn-row
                  [txn]="r.txn"
                  [showDate]="true"
                  (pressed)="open($event)"
                />
                @if (r.after !== null) {
                  <span class="wl-caption wl-loan-after">{{
                    afterText(r.after)
                  }}</span>
                }
              }
            </div>
          } @else {
            <wl-empty
              icon="history"
              title="No entries yet"
              body="Money you give or get with this person or shop shows here."
            />
          }
        </section>
      </div>
      <wl-loan-form
        [open]="editing()"
        [loan]="l"
        (closed)="editing.set(false)"
        (saved)="editing.set(false)"
      />
    } @else {
      <wl-appbar title="Loan" [back]="true" fallback="/loans" />
      <div class="wl-page">
        <wl-empty
          icon="handshake"
          title="Loan not found"
          body="It may have been removed on another device."
        />
      </div>
    }`,
})
export class LoanPage {
  readonly store = inject(Store);
  private readonly router = inject(Router);
  /** Route param. */
  readonly id = input.required<string>();
  readonly editing = signal(false);
  private readonly year = Number(todayLocal().slice(0, 4));

  readonly loan = computed(() => {
    const a = this.store.accountById().get(this.id());
    return a && a.type === 'loan' ? a : null;
  });
  readonly balance = computed(() => {
    const l = this.loan();
    return l ? (this.store.balances().get(l.id) ?? l.openingBalance) : 0;
  });
  readonly direction = computed(() => loanDirection(this.balance()));

  /** Newest first. The running balance is worked back from today's balance, so it is right even when older entries aren't on this device. */
  readonly history = computed<HistoryRow[]>(() => {
    const l = this.loan();
    if (!l) return [];
    const rows = this.store
      .transactions()
      .filter(
        (t) => !t.deletedAt && (t.accountId === l.id || t.toAccountId === l.id),
      );
    let after = this.balance();
    return rows.map((txn) => {
      if (txn.localDate < l.openingDate) return { txn, after: null };
      const row = { txn, after };
      after -= effectOn(l.id, txn);
      return row;
    });
  });

  constructor() {
    // Bring in older entries for this loan once, when online; the device only keeps recent ones.
    effect(() => {
      const id = this.loan()?.id;
      if (!id || this.fetched === id) return;
      this.fetched = id;
      untracked(
        () =>
          void this.store
            .fetchRange({ accountIds: id, limit: '500' })
            .catch(() => undefined),
      );
    });
  }
  private fetched: string | null = null;

  abs(n: number): number {
    return Math.abs(n);
  }

  day(d: string): string {
    return formatDay(d, this.year);
  }

  afterText(b: number): string {
    const d = loanDirection(b);
    const amount = formatTaka(Math.abs(b));
    return d === 'settled'
      ? 'Settled after this'
      : d === 'owes_you'
        ? `Then owed to you ${amount}`
        : `Then you owed ${amount}`;
  }

  add(params: Record<string, string | number>): void {
    void this.router.navigate(['/add'], { queryParams: params });
  }

  settle(): void {
    const l = this.loan();
    if (!l) return;
    const b = this.balance();
    // They owe you: money comes from the loan to your account. You owe: it goes to the loan.
    this.add(
      b > 0
        ? { type: 'transfer', from: l.id, amt: b, memo: 'Settled' }
        : { type: 'transfer', to: l.id, amt: -b, memo: 'Settled' },
    );
  }

  writeOff(): void {
    const l = this.loan();
    if (!l) return;
    const b = this.balance();
    // An expense from the loan brings a positive balance to zero; income brings a negative one up to zero.
    this.add(
      b > 0
        ? { type: 'expense', from: l.id, amt: b, memo: 'Written off' }
        : { type: 'income', from: l.id, amt: -b, memo: 'Forgiven' },
    );
  }

  open(t: Transaction): void {
    void this.router.navigate(['/entry', t.id]);
  }
}
