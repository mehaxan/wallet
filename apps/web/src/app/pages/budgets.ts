import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { addDays, formatPeriod, limitFor, monthPeriod, parseTaka, poishaToInput, shiftMonth, todayLocal, type Category, type Period } from '@wallet/shared';
import { Api, errorText } from '../core/api';
import { Store } from '../core/store';
import { Toasts } from '../core/ui-state';
import { TakaPipe, WlAmount, WlAppBar, WlBanner, WlBudgetBar, WlEmpty, WlIcon, WlSheet } from '../ui/ui';
import { budgetLines, rolledSpend, type BudgetLine } from './reporting-util';

interface OverviewBudget {
  categoryId: string;
  name: string;
  spent: number;
  limit: number | null;
}

/** The device keeps 90 days of entries; older months come from the server. */
const LOCAL_DAYS = 85;

/** Budgets (FR-BUD-1/2): soft monthly limits per category. */
@Component({
  selector: 'wl-budgets-page',
  imports: [RouterLink, WlAppBar, WlAmount, WlBudgetBar, WlSheet, WlBanner, WlEmpty, WlIcon, TakaPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <wl-appbar title="Budgets" [subtitle]="label()">
      <button type="button" class="wl-iconbtn" aria-label="Previous month" (click)="shift(-1)"><wl-icon name="chevronLeft" [size]="22" /></button>
      <button type="button" class="wl-iconbtn" aria-label="Next month" [disabled]="isCurrent()" (click)="shift(1)"><wl-icon name="chevronRight" [size]="22" /></button>
    </wl-appbar>
    <div class="wl-page">
      @if (remoteError()) {
        <wl-banner tone="warning" icon="offline" title="Can't load this month">{{ remoteError() }}</wl-banner>
      }
      <div class="wl-card-row">
        <div class="wl-card"><span class="wl-card-label">Budgeted</span><wl-amount [value]="totals().limit" size="lg" /></div>
        <div class="wl-card"><span class="wl-card-label">Spent</span><wl-amount [value]="totals().spent" size="lg" /></div>
        <div class="wl-card">
          <span class="wl-card-label">{{ totals().left >= 0 ? 'Left' : 'Over' }}</span>
          <wl-amount [value]="Math.abs(totals().left)" size="lg" [kind]="totals().left >= 0 ? 'neutral' : 'expense'" [colored]="totals().left < 0" />
        </div>
      </div>
      <p class="wl-caption">Budgets warn, they never block. Tap a category to set its limit.</p>

      @if (!withLimit().length && !noLimit().length) {
        <wl-empty icon="budgets" title="No spending yet" body="Set a monthly limit for the categories you want to keep an eye on." />
      }

      @for (g of withLimit(); track g.category.id) {
        <section class="wl-section" [attr.aria-label]="g.category.name">
          <div class="wl-section-head"><span class="wl-section-title">{{ g.category.name }}</span></div>
          <div class="wl-list">
            <button type="button" class="wl-budget-row" (click)="edit(g.category, g)">
              <wl-budget-bar [name]="g.derived ? g.category.name + ' (budgeted parts)' : g.children.length ? 'All ' + g.category.name.toLowerCase() : g.category.name" [spent]="g.spent" [limit]="g.limit!" />
            </button>
            @for (c of g.children; track c.category.id) {
              <button type="button" class="wl-budget-row" (click)="edit(c.category, c)">
                @if (c.limit) {
                  <wl-budget-bar [name]="c.category.name" [spent]="c.spent" [limit]="c.limit" />
                } @else {
                  <span class="wl-row-between"><span class="wl-budget-name">{{ c.category.name }}</span><span class="wl-caption">{{ c.spent | taka }} · no limit</span></span>
                }
              </button>
            }
          </div>
        </section>
      }

      @if (noLimit().length) {
        <section class="wl-section" aria-label="No limit">
          <div class="wl-section-head"><span class="wl-section-title">No limit</span></div>
          <div class="wl-list">
            @for (c of noLimit(); track c.category.id) {
              <button type="button" class="wl-prow" (click)="edit(c.category, c)">
                <span class="wl-prow-main"><span class="wl-prow-name">{{ c.category.name }}</span><span class="wl-prow-meta">{{ c.parent ?? 'Set a limit' }}</span></span>
                <wl-amount [value]="c.spent" [colored]="false" />
              </button>
            }
          </div>
        </section>
      }

      <a class="wl-btn wl-btn-ghost" routerLink="/goals">Savings goals</a>
    </div>

    <wl-sheet [open]="!!editing()" [title]="(editing()?.name ?? '') + ' limit'" (closed)="editing.set(null)">
      @if (editing(); as e) {
        <div class="wl-field wl-field-amount" [class.wl-field-error]="!!limitError()">
          <label for="budget-limit">Monthly limit</label>
          <div class="wl-field-box">
            <span class="wl-field-prefix">৳</span>
            <input id="budget-limit" inputmode="decimal" autocomplete="off" placeholder="0" [value]="limitText()" (input)="limitText.set($any($event.target).value)" (keydown.enter)="save()" />
          </div>
          <span class="wl-field-help">{{ limitError() ?? 'From ' + label() + ' on. Leave empty or 0 to remove the limit.' }}</span>
        </div>
        <p class="wl-caption">Spent so far: {{ e.spent | taka }}</p>
      }
      <div foot class="wl-row">
        @if (editing()?.limit) {
          <button type="button" class="wl-btn wl-btn-danger" [disabled]="saving()" (click)="limitText.set(''); save()">Remove</button>
        }
        <button type="button" class="wl-btn wl-btn-primary wl-grow" [disabled]="saving()" (click)="save()">Save limit</button>
      </div>
    </wl-sheet>
  `,
  styles: `
    .wl-budget-row { display: block; width: 100%; padding: var(--space-3) var(--space-4); border: 0; background: var(--surface-100); color: inherit; font: inherit; text-align: left; cursor: pointer; }
    .wl-budget-row + .wl-budget-row { border-top: 1px solid var(--line); }
    .wl-budget-row:hover { background: var(--surface-200); }
    .wl-budget-row:focus-visible { outline: none; box-shadow: inset 0 0 0 2px var(--brand); }
  `,
})
export class BudgetsPage {
  private readonly store = inject(Store);
  private readonly api = inject(Api);
  private readonly toasts = inject(Toasts);
  readonly Math = Math;
  private readonly today = todayLocal();
  private readonly startDay = computed(() => this.store.household()?.monthStartDay ?? 1);
  /** Months back from the current one. */
  readonly offset = signal(0);
  readonly period = computed<Period>(() => shiftMonth(monthPeriod(this.today, this.startDay()), this.offset(), this.startDay()));
  readonly label = computed(() => formatPeriod(this.period()));
  readonly isCurrent = computed(() => this.offset() >= 0);
  private readonly local = computed(() => this.period().start >= addDays(this.today, -LOCAL_DAYS));
  readonly remote = signal<OverviewBudget[] | null>(null);
  readonly remoteError = signal<string | null>(null);

  readonly editing = signal<{ id: string; name: string; spent: number; limit: number | null } | null>(null);
  readonly limitText = signal('');
  readonly saving = signal(false);
  readonly limitError = signal<string | null>(null);

  constructor() {
    effect(() => {
      const p = this.period();
      this.remote.set(null);
      this.remoteError.set(null);
      if (!this.local()) void this.loadRemote(p);
    });
  }

  private readonly spent = computed(() => {
    const remote = this.remote();
    if (!this.local() && remote) {
      // The server gives spending per category; roll children into their groups here.
      const byId = this.store.categoryById();
      const m = new Map<string, number>();
      for (const b of remote) {
        let c = byId.get(b.categoryId);
        while (c) {
          m.set(c.id, (m.get(c.id) ?? 0) + b.spent);
          c = c.parentId ? byId.get(c.parentId) : undefined;
        }
      }
      return m;
    }
    return rolledSpend(this.store.categories(), this.store.transactions(), this.period());
  });

  readonly lines = computed(() => budgetLines(this.store.categories(), this.store.budgets(), this.spent(), this.period().start));
  readonly withLimit = computed(() => this.lines().filter((g) => g.limit || g.children.some((c) => c.limit)));
  readonly noLimit = computed(() => {
    const byId = this.store.categoryById();
    const out: (BudgetLine & { parent: string | null })[] = [];
    for (const g of this.lines()) {
      if (this.withLimit().includes(g)) continue;
      if (!g.children.length) {
        if (g.spent || !g.category.system) out.push({ ...g, parent: null });
        continue;
      }
      for (const c of g.children) if (c.spent) out.push({ ...c, parent: byId.get(g.category.id)?.name ?? null });
    }
    return out.sort((a, b) => b.spent - a.spent);
  });

  readonly totals = computed(() => {
    let limit = 0;
    let spent = 0;
    // Count spending only where a limit applies, so "left" means something.
    for (const g of this.withLimit()) {
      if (this.ownLimit(g.category.id)) {
        limit += g.limit ?? 0;
        spent += g.spent;
      } else {
        for (const c of g.children) if (c.limit) {
          limit += c.limit;
          spent += c.spent;
        }
      }
    }
    return { limit, spent, left: limit - spent };
  });

  private ownLimit(categoryId: string): boolean {
    return !!limitFor(this.store.budgets(), categoryId, this.period().start);
  }

  shift(n: number): void {
    this.offset.update((o) => Math.min(0, o + n));
  }

  private async loadRemote(p: Period): Promise<void> {
    try {
      const r = await this.api.get<{ budgets: OverviewBudget[] }>(`/reports/overview?date=${p.start}`);
      if (this.period().start === p.start) this.remote.set(r.budgets);
    } catch (e) {
      if (this.period().start === p.start) this.remoteError.set(errorText(e));
    }
  }

  edit(c: Category, l: BudgetLine): void {
    const own = this.ownLimit(c.id) ? l.limit : null;
    this.editing.set({ id: c.id, name: c.name, spent: l.spent, limit: own });
    this.limitText.set(own ? poishaToInput(own) : '');
    this.limitError.set(null);
  }

  async save(): Promise<void> {
    const e = this.editing();
    if (!e) return;
    const text = this.limitText().trim();
    const limit = text ? parseTaka(text) : 0;
    if (limit === null || limit < 0) {
      this.limitError.set('Enter an amount in taka, like 5000');
      return;
    }
    this.saving.set(true);
    try {
      await this.store.mutate((api) => api.put('/budgets', { categoryId: e.id, fromMonth: this.period().start, limit }));
      this.toasts.show(limit ? `${e.name} limit saved` : `${e.name} limit removed`);
      this.editing.set(null);
    } catch (err) {
      this.limitError.set(errorText(err));
    } finally {
      this.saving.set(false);
    }
  }
}
