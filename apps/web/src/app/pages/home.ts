import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import {
  addDays, daysBetween, daysLeft, dueDates, formatPeriod, isLiability, loanTotals, monthPeriod, shiftMonth, summarize, todayLocal, weekPeriod,
  type Transaction,
} from '@wallet/shared';
import { Store } from '../core/store';
import { WlTxnRow } from '../ui/txn-row';
import { TakaPipe, WlAmount, WlAppBar, WlBanner, WlBudgetBar, WlIcon } from '../ui/ui';
import { budgetLines, nearLimit, rolledSpend } from './reporting-util';

/** Home (FR-DSH-1/2): today and this month at a glance, from the device cache so it opens offline. */
@Component({
  selector: 'wl-home-page',
  imports: [RouterLink, WlAppBar, WlAmount, WlTxnRow, WlBudgetBar, WlBanner, WlIcon, TakaPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <wl-appbar [title]="title()" [subtitle]="periodLabel()">
      <a class="wl-iconbtn" routerLink="/search" aria-label="Search"><wl-icon name="search" [size]="22" /></a>
    </wl-appbar>
    <div class="wl-page">
      @if (!store.loaded()) {
        <p class="wl-caption">Loading…</p>
      } @else {
        <div class="wl-grid-desk">
          <div class="wl-stack-lg">
            <section class="wl-hero" aria-label="This month">
              <span class="wl-card-label">Spent this month</span>
              <wl-amount [value]="month().expense" size="hero" [decimals]="false" />
              <span class="wl-card-delta">
                @if (delta() !== null) {
                  <b [class.up]="delta()! < 0" [class.down]="delta()! > 0">{{ deltaAbs() | taka }} {{ delta()! > 0 ? 'more' : 'less' }}</b> than this point last month ·
                }
                {{ left() }} day{{ left() === 1 ? '' : 's' }} left
              </span>
            </section>

            <div class="wl-card-row">
              <div class="wl-card">
                <span class="wl-card-label">Income</span>
                <wl-amount [value]="month().income" size="lg" kind="income" [colored]="false" />
              </div>
              <div class="wl-card">
                <span class="wl-card-label">Saved</span>
                <wl-amount [value]="month().net" size="lg" />
                <span class="wl-card-delta">{{ month().income ? month().savingsRate + '% of income' : 'No income yet' }}</span>
              </div>
            </div>

            @if (due().length) {
              <a routerLink="/templates" class="wl-link-block">
                <wl-banner tone="info" icon="repeat" [title]="due().length === 1 ? '1 recurring entry is due' : due().length + ' recurring entries are due'">
                  {{ dueNames() }} · Tap to review
                </wl-banner>
              </a>
            }
            @if (reviewDay()) {
              <a routerLink="/review" class="wl-link-block">
                <wl-banner tone="success" icon="calendar" title="Weekly review">The week ends today. Take two minutes to look back.</wl-banner>
              </a>
            }

            <section class="wl-section" aria-labelledby="today-h">
              <div class="wl-section-head">
                <span class="wl-section-title" id="today-h">Today</span>
                @if (today().length) {
                  <span class="wl-section-total"><wl-amount [value]="todaySpent()" kind="expense" [colored]="false" /></span>
                }
              </div>
              @if (today().length) {
                <div class="wl-list">
                  @for (t of today(); track t.id) {
                    <wl-txn-row [txn]="t" (pressed)="open($event)" />
                  }
                </div>
              } @else {
                <div class="wl-list"><div class="wl-list-empty wl-stack">
                  <span>Nothing yet today</span>
                  <a class="wl-btn wl-btn-primary" routerLink="/add"><wl-icon name="plus" [size]="18" /> Add entry</a>
                </div></div>
              }
              @if (yesterdayCount()) {
                <a class="wl-btn wl-btn-ghost" routerLink="/activity">See all activity</a>
              }
            </section>
          </div>

          <div class="wl-stack-lg">
            @if (watch().length) {
              <section class="wl-section" aria-labelledby="watch-h">
                <div class="wl-section-head">
                  <span class="wl-section-title" id="watch-h">Budgets to watch</span>
                  <a class="wl-caption" routerLink="/budgets">All budgets</a>
                </div>
                <div class="wl-card wl-stack">
                  @for (b of watch(); track b.category.id) {
                    <wl-budget-bar [name]="b.category.name" [spent]="b.spent" [limit]="b.limit!" />
                  }
                </div>
              </section>
            } @else if (hasBudgets()) {
              <a routerLink="/budgets" class="wl-link-block"><wl-banner tone="success" icon="check" title="Budgets on track">No category is near its limit.</wl-banner></a>
            }

            <section class="wl-section" aria-labelledby="acct-h">
              <div class="wl-section-head">
                <span class="wl-section-title" id="acct-h">Accounts</span>
                <span class="wl-section-total"><span class="wl-caption">Net worth </span><wl-amount [value]="netWorth()" [colored]="false" /></span>
              </div>
              <div class="wl-accts" role="list">
                @for (a of accounts(); track a.id) {
                  <a class="wl-acct" role="listitem" routerLink="/accounts">
                    <span class="wl-acct-top"><wl-icon [name]="a.icon" [size]="16" /> {{ a.name }}</span>
                    <wl-amount [value]="a.balance" [colored]="false" />
                    @if (a.owed) {
                      <span class="wl-caption">Owed</span>
                    }
                  </a>
                } @empty {
                  <a class="wl-btn" routerLink="/accounts">Add an account</a>
                }
                @if (loans(); as l) {
                  <a class="wl-acct" role="listitem" routerLink="/loans">
                    <span class="wl-acct-top"><wl-icon name="handshake" [size]="16" /> Loans</span>
                    <wl-amount [value]="l.net" [colored]="false" />
                    <span class="wl-caption">{{ l.open }} open</span>
                  </a>
                }
              </div>
            </section>

            @if (untracked()) {
              <p class="wl-caption">{{ untracked() | taka }} of cash went untracked this month. <a routerLink="/accounts">Count cash</a></p>
            }
          </div>
        </div>
      }
    </div>
  `,
})
export class HomePage {
  readonly store = inject(Store);
  private readonly router = inject(Router);
  private readonly todayDate = todayLocal();
  private readonly startDay = computed(() => this.store.household()?.monthStartDay ?? 1);

  readonly title = computed(() => this.store.household()?.name ?? 'Wallet');
  readonly period = computed(() => monthPeriod(this.todayDate, this.startDay()));
  readonly periodLabel = computed(() => formatPeriod(this.period()));
  readonly month = computed(() => summarize(this.store.transactions(), this.period()));
  readonly left = computed(() => daysLeft(this.todayDate, this.period()));

  /** This month so far against last month up to the same day. */
  readonly delta = computed(() => {
    const prev = shiftMonth(this.period(), -1, this.startDay());
    const days = daysBetween(this.period().start, this.todayDate) + 1;
    const cut = addDays(prev.start, days) < prev.end ? addDays(prev.start, days) : prev.end;
    const before = summarize(this.store.transactions(), { start: prev.start, end: cut }).expense;
    if (!before && !this.month().expense) return null;
    return this.month().expense - before;
  });
  readonly deltaAbs = computed(() => Math.abs(this.delta() ?? 0));

  readonly today = computed(() => this.store.transactions().filter((t) => t.localDate === this.todayDate && !t.deletedAt));
  readonly todaySpent = computed(() => this.today().filter((t) => t.type === 'expense').reduce((s, t) => s + t.amount, 0));
  readonly yesterdayCount = computed(() => this.store.transactions().some((t) => t.localDate < this.todayDate));

  private readonly lines = computed(() =>
    budgetLines(this.store.categories(), this.store.budgets(), rolledSpend(this.store.categories(), this.store.transactions(), this.period()), this.period().start),
  );
  readonly watch = computed(() => nearLimit(this.lines()).slice(0, 4));
  readonly hasBudgets = computed(() => this.lines().some((l) => l.limit));

  private readonly allAccounts = computed(() =>
    this.store.accounts().map((a) => {
      const balance = this.store.balances().get(a.id) ?? a.openingBalance;
      const icon = a.type === 'cash' ? 'cash' : a.type === 'mobile_wallet' ? 'phone' : a.type === 'savings' ? 'savings' : a.type.includes('card') ? 'card' : 'bank';
      return { id: a.id, name: a.name, balance, icon, owed: isLiability(a.type) && balance < 0, loan: a.type === 'loan' };
    }),
  );
  readonly accounts = computed(() => this.allAccounts().filter((a) => !a.loan));
  /** One tile for all loans; null when none is open. Net worth still counts them. */
  readonly loans = computed(() => {
    const t = loanTotals(this.allAccounts().filter((a) => a.loan).map((a) => a.balance));
    return t.open ? t : null;
  });
  readonly netWorth = computed(() => this.allAccounts().reduce((s, a) => s + a.balance, 0));

  readonly due = computed(() => this.store.templates().filter((t) => t.schedule && !t.autoPost && dueDates(t.schedule, t.handledThrough, this.todayDate).length));
  readonly dueNames = computed(() => this.due().slice(0, 3).map((t) => t.name).join(', ') + (this.due().length > 3 ? '…' : ''));

  readonly reviewDay = computed(() => weekPeriod(this.todayDate, this.store.household()?.weekStartDay ?? 6).end === addDays(this.todayDate, 1));

  readonly untracked = computed(() => {
    const id = this.store.categoriesAll().find((c) => c.system === 'untracked')?.id;
    if (!id) return 0;
    return this.store.transactions().filter((t) => t.categoryId === id && t.type === 'expense' && t.localDate >= this.period().start && t.localDate < this.period().end).reduce((s, t) => s + t.amount, 0);
  });

  open(t: Transaction): void {
    void this.router.navigate(['/entry', t.id]);
  }
}
