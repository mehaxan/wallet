import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
} from '@angular/core';
import { Router } from '@angular/router';
import { loanDirection, loanTotals, type Account } from '@wallet/shared';
import { Store } from '../core/store';
import { TakaPipe, WlAppBar, WlEmpty, WlIcon } from '../ui/ui';
import { WlLoanForm } from './loan-form';

interface LoanRow {
  loan: Account;
  balance: number;
  direction: 'owes_you' | 'you_owe' | 'settled';
}

/** Loans and dues: money lent, borrowed, or owed to a shop (FR-ACC-5). */
@Component({
  selector: 'wl-loans-page',
  imports: [WlAppBar, WlEmpty, WlIcon, TakaPipe, WlLoanForm],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<wl-appbar title="Loans and dues" [back]="true" fallback="/more">
      <button
        type="button"
        class="wl-iconbtn"
        aria-label="New loan or due"
        (click)="creating.set(true)"
      >
        <wl-icon name="plus" [size]="22" />
      </button>
    </wl-appbar>
    <div class="wl-page">
      @if (rows().length) {
        <div class="wl-card">
          <div class="wl-grid-2">
            <div class="wl-stack">
              <span class="wl-card-label">Owed to you</span>
              <span class="wl-amount wl-amount-lg wl-amount-income">{{
                totals().owedToYou | taka
              }}</span>
            </div>
            <div class="wl-stack">
              <span class="wl-card-label">You owe</span>
              <span class="wl-amount wl-amount-lg wl-amount-expense">{{
                totals().youOwe | taka
              }}</span>
            </div>
          </div>
          <span class="wl-card-delta">Both count in net worth.</span>
        </div>
      }

      @if (open().length) {
        <section class="wl-section">
          <div class="wl-section-head">
            <span class="wl-section-title">Open</span>
          </div>
          <div class="wl-menu-list">
            @for (r of open(); track r.loan.id) {
              <button type="button" class="wl-menu" (click)="go(r.loan.id)">
                <span class="wl-menu-icon"><wl-icon name="handshake" /></span>
                <span class="wl-menu-main">
                  <span class="wl-menu-title">{{ r.loan.name }}</span>
                  <span class="wl-menu-sub">{{
                    r.direction === 'owes_you' ? 'Owes you' : 'You owe'
                  }}</span>
                </span>
                <span
                  class="wl-amount"
                  [class.wl-amount-income]="r.direction === 'owes_you'"
                  [class.wl-amount-expense]="r.direction === 'you_owe'"
                  >{{ abs(r.balance) | taka }}</span
                >
              </button>
            }
          </div>
        </section>
      }

      @if (settled().length) {
        <section class="wl-section">
          <div class="wl-section-head">
            <span class="wl-section-title">Settled</span>
          </div>
          <div class="wl-menu-list">
            @for (r of settled(); track r.loan.id) {
              <button type="button" class="wl-menu" (click)="go(r.loan.id)">
                <span class="wl-menu-icon"><wl-icon name="check" /></span>
                <span class="wl-menu-main"
                  ><span class="wl-menu-title">{{ r.loan.name }}</span
                  ><span class="wl-menu-sub">Nothing owed</span></span
                >
              </button>
            }
          </div>
          <p class="wl-caption">
            Archive a settled loan from its page to hide it here.
          </p>
        </section>
      }

      @if (!rows().length) {
        <wl-empty
          icon="handshake"
          title="No loans or dues"
          body="Keep track of money you lend or borrow, and what you owe a shop when you buy on credit."
        >
          <button
            type="button"
            class="wl-btn wl-btn-primary"
            (click)="creating.set(true)"
          >
            Add a loan or due
          </button>
        </wl-empty>
        <div class="wl-card wl-stack">
          <span class="wl-card-label">How it works</span>
          <p class="wl-caption">
            Each loan is with one person or shop. Giving or getting money moves
            it between your account and the loan, so it isn't counted as
            spending or income.
          </p>
          <p class="wl-caption">
            Buying on credit, or someone paying for you, is spending on the day
            it happens. Paying it back later is not counted a second time.
          </p>
        </div>
      }

      @if (archived().length) {
        <button
          type="button"
          class="wl-btn wl-btn-ghost wl-more-toggle"
          [attr.aria-expanded]="showArchived()"
          (click)="showArchived.set(!showArchived())"
        >
          Archived ({{ archived().length }})
        </button>
        @if (showArchived()) {
          <div class="wl-menu-list">
            @for (a of archived(); track a.id) {
              <button type="button" class="wl-menu" (click)="go(a.id)">
                <span class="wl-menu-main"
                  ><span class="wl-menu-title">{{ a.name }}</span></span
                >
                <span class="wl-amount">{{ abs(balance(a)) | taka }}</span>
              </button>
            }
          </div>
        }
      }
    </div>

    <wl-loan-form
      [open]="creating()"
      (closed)="creating.set(false)"
      (saved)="created($event)"
    />`,
})
export class LoansPage {
  readonly store = inject(Store);
  private readonly router = inject(Router);

  readonly creating = signal(false);
  readonly showArchived = signal(false);

  readonly rows = computed<LoanRow[]>(() =>
    this.store.loans().map((loan) => {
      const balance = this.balance(loan);
      return { loan, balance, direction: loanDirection(balance) };
    }),
  );
  /** Biggest amounts first. */
  readonly open = computed(() =>
    this.rows()
      .filter((r) => r.direction !== 'settled')
      .sort((a, b) => Math.abs(b.balance) - Math.abs(a.balance)),
  );
  readonly settled = computed(() =>
    this.rows().filter((r) => r.direction === 'settled'),
  );
  readonly totals = computed(() =>
    loanTotals(this.rows().map((r) => r.balance)),
  );
  readonly archived = computed(() =>
    this.store.accountsAll().filter((a) => a.type === 'loan' && a.archived),
  );

  balance(a: Account): number {
    return this.store.balances().get(a.id) ?? a.openingBalance;
  }

  abs(n: number): number {
    return Math.abs(n);
  }

  go(id: string): void {
    void this.router.navigate(['/loans', id]);
  }

  created(id: string): void {
    this.creating.set(false);
    this.go(id);
  }
}
