import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { addDays, formatDay, formatPeriod, formatTaka, isLocalDate, monthPeriod, shiftMonth, todayLocal, weekPeriod, type Period } from '@wallet/shared';
import { Api, ApiError, errorText } from '../core/api';
import { Store } from '../core/store';
import { TakaPipe, WlAmount, WlAppBar, WlBanner, WlChips, WlEmpty, WlIcon, WlSeg } from '../ui/ui';
import { cacheGet, cacheSet } from './reporting-util';

type Range = 'week' | 'month' | 'year' | 'custom';
type GroupBy = 'parent' | 'category' | 'account' | 'user' | 'item' | 'why' | 'occasion' | 'forWhom' | 'type';

interface GroupRow {
  key: string | null;
  label: string;
  income: number;
  expense: number;
  count: number;
  average?: number;
}

interface Summary {
  period: Period & { label: string };
  totals: { income: number; expense: number; net: number; savingsRate: number; count: number };
  groupBy: GroupBy;
  groups: GroupRow[];
}

const GROUP_OPTIONS: { value: GroupBy; label: string }[] = [
  { value: 'parent', label: 'Category group' },
  { value: 'category', label: 'Category' },
  { value: 'account', label: 'Account' },
  { value: 'user', label: 'Person' },
  { value: 'item', label: 'Item' },
  { value: 'why', label: 'Why' },
  { value: 'occasion', label: 'Occasion' },
  { value: 'forWhom', label: 'For whom' },
  { value: 'type', label: 'Type' },
];

const WHY_LABEL: Record<string, string> = { need: 'Need', want: 'Want', emergency: 'Emergency', gift: 'Gift', planned: 'Planned' };
const TYPE_LABEL: Record<string, string> = { expense: 'Expenses', income: 'Income', transfer: 'Transfers' };

/** Reports (FR-RPT-1/2/4): any range, grouped any way, with CSV and PDF. */
@Component({
  selector: 'wl-reports-page',
  imports: [RouterLink, WlAppBar, WlAmount, WlBanner, WlChips, WlEmpty, WlIcon, WlSeg, TakaPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <wl-appbar title="Reports" [subtitle]="periodLabel()">
      <a class="wl-iconbtn" routerLink="/trends" aria-label="Trends"><wl-icon name="chart" [size]="22" /></a>
    </wl-appbar>
    <div class="wl-page">
      <div class="wl-stack">
        <wl-seg label="Range" [options]="rangeOptions" [value]="range()" (valueChange)="setRange($any($event))" />
        @if (range() === 'custom') {
          <div class="wl-grid-2">
            <div class="wl-field"><label for="rep-from">From</label><div class="wl-field-box"><input id="rep-from" type="date" [value]="from()" (change)="from.set($any($event.target).value)" /></div></div>
            <div class="wl-field"><label for="rep-to">To (inclusive)</label><div class="wl-field-box"><input id="rep-to" type="date" [value]="toIncl()" (change)="setTo($any($event.target).value)" /></div></div>
          </div>
        } @else {
          <div class="wl-row-between">
            <button type="button" class="wl-iconbtn" aria-label="Previous" (click)="shift(-1)"><wl-icon name="chevronLeft" /></button>
            <span class="wl-cal-month">{{ periodLabel() }}</span>
            <button type="button" class="wl-iconbtn" aria-label="Next" [disabled]="offset() >= 0" (click)="shift(1)"><wl-icon name="chevronRight" /></button>
          </div>
        }
        <wl-chips label="Group by" [options]="groupOptions" [value]="groupBy()" [clearable]="false" (valueChange)="setGroup($any($event))" />
        @if (drill(); as d) {
          <div class="wl-row">
            <span class="wl-caption">Showing</span>
            <button type="button" class="wl-choice is-on" (click)="drill.set(null)" [attr.aria-label]="'Clear filter ' + d.label">{{ d.label }} ✕</button>
          </div>
        }
      </div>

      @if (offline()) {
        <wl-banner tone="warning" icon="offline" title="Offline">{{ summary() ? 'Showing the last saved copy of this report.' : 'Reports need a connection. Connect and try again.' }}</wl-banner>
      } @else if (error()) {
        <wl-banner tone="danger" icon="alert" title="Couldn't load the report">{{ error() }}</wl-banner>
      }

      @if (summary(); as s) {
        <div class="wl-card-row">
          <div class="wl-card"><span class="wl-card-label">Income</span><wl-amount [value]="s.totals.income" size="lg" kind="income" [colored]="false" /></div>
          <div class="wl-card"><span class="wl-card-label">Spent</span><wl-amount [value]="s.totals.expense" size="lg" /></div>
        </div>
        <div class="wl-card-row">
          <div class="wl-card"><span class="wl-card-label">Saved</span><wl-amount [value]="s.totals.net" size="lg" /></div>
          <div class="wl-card"><span class="wl-card-label">Savings rate</span><span class="wl-amount wl-amount-lg">{{ s.totals.income ? s.totals.savingsRate + '%' : '–' }}</span></div>
        </div>

        <section class="wl-section" aria-labelledby="rep-groups">
          <div class="wl-section-head">
            <span class="wl-section-title" id="rep-groups">{{ groupTitle() }}</span>
            <span class="wl-caption">{{ s.totals.count }} entr{{ s.totals.count === 1 ? 'y' : 'ies' }}</span>
          </div>
          @if (rows().length) {
            <div class="wl-card">
              <div class="wl-catbars">
                @for (r of rows(); track r.key ?? r.name) {
                  <button type="button" class="wl-catbar wl-catbar-btn" [disabled]="!canDrill(r)" (click)="drillInto(r)">
                    <span class="wl-catbar-head">
                      <span class="wl-catbar-name">{{ r.name }}</span>
                      <span class="wl-catbar-value">{{ r.value | taka: r.kind }} <span class="wl-catbar-share">{{ r.share }}%</span></span>
                    </span>
                    <span class="wl-catbar-track"><span class="wl-catbar-fill" [class.is-income]="r.kind === 'income'" [style.width.%]="r.share"></span></span>
                    @if (r.meta) {
                      <span class="wl-caption">{{ r.meta }}</span>
                    }
                  </button>
                }
              </div>
            </div>
          } @else {
            <wl-empty icon="chart" title="Nothing in this range" body="Try a longer range or another grouping." />
          }
        </section>

        <div class="wl-row">
          <a class="wl-btn wl-grow" [href]="'/api/reports/export.csv?' + query()" download><wl-icon name="download" [size]="18" /> CSV</a>
          <a class="wl-btn wl-grow" [href]="'/api/reports/export.pdf?' + query()" download><wl-icon name="file" [size]="18" /> PDF</a>
        </div>
      } @else if (loading()) {
        <p class="wl-caption">Loading…</p>
      }

      <div class="wl-menu-list">
        <a class="wl-menu" routerLink="/trends"><span class="wl-menu-icon"><wl-icon name="chart" /></span><span class="wl-menu-main"><span class="wl-menu-title">Trends</span><span class="wl-menu-sub">Month by month, savings and net worth</span></span><wl-icon name="chevronRight" cls="wl-menu-chev" /></a>
        <a class="wl-menu" routerLink="/review"><span class="wl-menu-icon"><wl-icon name="calendar" /></span><span class="wl-menu-main"><span class="wl-menu-title">Weekly review</span><span class="wl-menu-sub">This week against a usual week</span></span><wl-icon name="chevronRight" cls="wl-menu-chev" /></a>
      </div>
    </div>
  `,
  styles: `
    .wl-catbar-btn { border: 0; background: transparent; color: inherit; font: inherit; text-align: left; padding: 0; cursor: pointer; width: 100%; }
    .wl-catbar-btn:disabled { cursor: default; }
    .wl-catbar-btn:focus-visible { outline: none; box-shadow: 0 0 0 2px var(--surface-100), 0 0 0 4px var(--brand); border-radius: var(--radius-sm); }
    .wl-catbar-fill.is-income { background: var(--income); }
  `,
})
export class ReportsPage {
  private readonly api = inject(Api);
  private readonly store = inject(Store);
  private readonly today = todayLocal();
  readonly rangeOptions = [
    { value: 'week', label: 'Week' },
    { value: 'month', label: 'Month' },
    { value: 'year', label: 'Year' },
    { value: 'custom', label: 'Custom' },
  ];
  readonly groupOptions = GROUP_OPTIONS;

  readonly range = signal<Range>('month');
  readonly offset = signal(0);
  readonly from = signal(addDays(this.today, -29));
  /** Exclusive end, like every Period. */
  readonly to = signal(addDays(this.today, 1));
  readonly groupBy = signal<GroupBy>('parent');
  readonly drill = signal<{ kind: 'categoryId' | 'itemId'; id: string; label: string } | null>(null);

  readonly summary = signal<Summary | null>(null);
  readonly loading = signal(false);
  readonly offline = signal(false);
  readonly error = signal<string | null>(null);

  private readonly hh = computed(() => this.store.household());
  readonly toIncl = computed(() => addDays(this.to(), -1));

  /** The period this view covers. */
  readonly period = computed<Period>(() => {
    const h = this.hh();
    const n = this.offset();
    switch (this.range()) {
      case 'week': {
        const p = weekPeriod(this.today, h?.weekStartDay ?? 6);
        return { start: addDays(p.start, 7 * n), end: addDays(p.end, 7 * n) };
      }
      case 'year': {
        const y = Number(this.today.slice(0, 4)) + n;
        return { start: `${y}-01-01`, end: `${y + 1}-01-01` };
      }
      case 'custom':
        return { start: this.from(), end: this.to() };
      default:
        return shiftMonth(monthPeriod(this.today, h?.monthStartDay ?? 1), n, h?.monthStartDay ?? 1);
    }
  });

  readonly periodLabel = computed(() => {
    const p = this.period();
    if (this.range() === 'year') return p.start.slice(0, 4);
    if (this.range() === 'month') return formatPeriod(p);
    const year = Number(this.today.slice(0, 4));
    return `${formatDay(p.start, year)} – ${formatDay(addDays(p.end, -1), year)}`;
  });

  /** Same query for the JSON, CSV and PDF so the files match the screen. */
  readonly query = computed(() => {
    const p = this.period();
    const q = new URLSearchParams({ from: p.start, to: p.end, groupBy: this.groupBy() });
    const d = this.drill();
    if (d) q.set(d.kind, d.id);
    return q.toString();
  });

  readonly groupTitle = computed(() => (this.groupBy() === 'type' ? 'By type' : 'Spending by ' + (GROUP_OPTIONS.find((g) => g.value === this.groupBy())?.label.toLowerCase() ?? '')));

  readonly rows = computed(() => {
    const s = this.summary();
    if (!s) return [];
    const byType = s.groupBy === 'type';
    const incomeOnly = !byType && s.groups.every((g) => !g.expense) && s.groups.some((g) => g.income);
    const value = (g: GroupRow) => (byType ? g.income + g.expense : incomeOnly ? g.income : g.expense);
    const list = s.groups.filter((g) => value(g) > 0);
    const total = list.reduce((sum, g) => sum + value(g), 0) || 1;
    return list
      .map((g) => ({
        key: g.key,
        name: this.labelFor(g),
        value: value(g),
        kind: (byType ? (g.key === 'income' ? 'income' : g.key === 'transfer' ? 'transfer' : 'expense') : incomeOnly ? 'income' : 'neutral') as 'income' | 'expense' | 'transfer' | 'neutral',
        share: Math.round((value(g) / total) * 100),
        meta: s.groupBy === 'item' && g.average ? `${g.count} × about ${this.formatAvg(g.average)}` : !byType && g.income && g.expense ? `Income ${this.formatAvg(g.income)}` : null,
      }))
      .sort((a, b) => b.value - a.value);
  });

  constructor() {
    effect(() => {
      const q = this.query();
      void this.load(q);
    });
  }

  private labelFor(g: GroupRow): string {
    if (this.groupBy() === 'why') return g.key ? WHY_LABEL[g.key] ?? g.label : 'Not set';
    if (this.groupBy() === 'type') return TYPE_LABEL[g.key ?? ''] ?? g.label;
    if ((this.groupBy() === 'occasion' || this.groupBy() === 'forWhom') && !g.key) return 'Not set';
    return g.label;
  }

  private formatAvg(v: number): string {
    return formatTaka(v);
  }

  private async load(q: string): Promise<void> {
    const key = `wl-report:${this.store.household()?.id ?? ''}:${q}`;
    this.loading.set(true);
    this.error.set(null);
    const cached = cacheGet<Summary>(key);
    this.summary.set(cached);
    try {
      const s = await this.api.get<Summary>(`/reports/summary?${q}`);
      if (q !== this.query()) return;
      this.summary.set(s);
      this.offline.set(false);
      cacheSet(key, s);
    } catch (e) {
      if (q !== this.query()) return;
      if (e instanceof ApiError && e.offline) this.offline.set(true);
      else this.error.set(errorText(e));
    } finally {
      if (q === this.query()) this.loading.set(false);
    }
  }

  setRange(r: Range): void {
    this.range.set(r);
    this.offset.set(0);
  }

  setGroup(g: GroupBy | null): void {
    if (g) this.groupBy.set(g);
  }

  setTo(v: string): void {
    if (isLocalDate(v)) this.to.set(addDays(v, 1));
  }

  shift(n: number): void {
    this.offset.update((o) => Math.min(0, o + n));
  }

  canDrill(r: { key: string | null }): boolean {
    return !!r.key && !this.drill() && (this.groupBy() === 'parent' || this.groupBy() === 'category' || this.groupBy() === 'item');
  }

  /** Drill down: a category group shows its categories, a category shows its items. */
  drillInto(r: { key: string | null; name: string }): void {
    if (!this.canDrill(r) || !r.key) return;
    if (this.groupBy() === 'item') {
      this.drill.set({ kind: 'itemId', id: r.key, label: r.name });
      this.groupBy.set('account');
      return;
    }
    this.drill.set({ kind: 'categoryId', id: r.key, label: r.name });
    this.groupBy.set(this.groupBy() === 'parent' ? 'category' : 'item');
  }
}
