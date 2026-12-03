import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { monthName } from '@wallet/shared';
import { Api, ApiError, errorText } from '../core/api';
import { Store } from '../core/store';
import { TakaPipe, WlAmount, WlAppBar, WlBanner, WlSeg } from '../ui/ui';
import { WlBarChart, WlLineChart, type ChartPoint } from './charts';
import { cacheGet, cacheSet } from './reporting-util';

interface TrendMonth {
  start: string;
  end: string;
  label: string;
  income: number;
  expense: number;
  net: number;
  budget: number;
  savingsRate: number;
  netWorth: number;
}

interface Trends {
  months: TrendMonth[];
  topCategories: { key: string | null; label: string; total: number; share: number }[];
}

/** Trends (FR-RPT-5, FR-DSH-3/4): month by month spending, savings and net worth. */
@Component({
  selector: 'wl-trends-page',
  imports: [WlAppBar, WlAmount, WlBanner, WlSeg, WlBarChart, WlLineChart, TakaPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <wl-appbar title="Trends" [back]="true" [subtitle]="subtitle()" />
    <div class="wl-page">
      <wl-seg label="Months" [options]="monthOptions" [value]="months()" (valueChange)="months.set($event)" />

      @if (offline()) {
        <wl-banner tone="warning" icon="offline" title="Offline">{{ data() ? 'Showing the last saved copy.' : 'Trends need a connection.' }}</wl-banner>
      } @else if (error()) {
        <wl-banner tone="danger" icon="alert" title="Couldn't load trends">{{ error() }}</wl-banner>
      }

      @if (data(); as d) {
        <div class="wl-card-row">
          <div class="wl-card">
            <span class="wl-card-label">Average spend</span>
            <wl-amount [value]="avg().expense" size="lg" />
            <span class="wl-card-delta">a month</span>
          </div>
          <div class="wl-card">
            <span class="wl-card-label">Average saved</span>
            <wl-amount [value]="avg().net" size="lg" />
            <span class="wl-card-delta">{{ avg().rate }}% of income</span>
          </div>
        </div>

        <section class="wl-card wl-stack" aria-labelledby="tr-spend">
          <span class="wl-card-label" id="tr-spend">Spending each month</span>
          <wl-bar-chart [points]="spend()" label="Spending each month" [showAverage]="true" />
          <span class="wl-caption">Dashed line: average. Red: over the month's total budget.</span>
        </section>

        <section class="wl-card wl-stack" aria-labelledby="tr-income">
          <span class="wl-card-label" id="tr-income">Income each month</span>
          <wl-bar-chart [points]="income()" label="Income each month" />
        </section>

        <section class="wl-card wl-stack" aria-labelledby="tr-nw">
          <div class="wl-row-between">
            <span class="wl-card-label" id="tr-nw">Net worth</span>
            <wl-amount [value]="lastNetWorth()" [colored]="false" />
          </div>
          <wl-line-chart [points]="netWorth()" label="Net worth at each month end" />
        </section>

        @if (d.topCategories.length) {
          <section class="wl-section" aria-labelledby="tr-top">
            <div class="wl-section-head"><span class="wl-section-title" id="tr-top">Where it went</span></div>
            <div class="wl-card"><div class="wl-catbars">
              @for (c of d.topCategories; track c.key ?? c.label) {
                <div class="wl-catbar">
                  <span class="wl-catbar-head"><span class="wl-catbar-name">{{ c.label }}</span><span class="wl-catbar-value">{{ c.total | taka }} <span class="wl-catbar-share">{{ c.share }}%</span></span></span>
                  <span class="wl-catbar-track"><span class="wl-catbar-fill" [style.width.%]="c.share"></span></span>
                </div>
              }
            </div></div>
          </section>
        }

        <section class="wl-section" aria-labelledby="tr-table">
          <div class="wl-section-head"><span class="wl-section-title" id="tr-table">Month by month</span></div>
          <div class="wl-table-wrap">
            <table class="wl-table">
              <thead><tr><th scope="col">Month</th><th scope="col">Income</th><th scope="col">Spent</th><th scope="col">Budget</th><th scope="col">Saved</th><th scope="col">Net worth</th></tr></thead>
              <tbody>
                @for (m of rowsDesc(); track m.start) {
                  <tr>
                    <th scope="row">{{ m.label }}</th>
                    <td>{{ m.income | taka }}</td>
                    <td [class.is-over]="m.budget && m.expense > m.budget">{{ m.expense | taka }}</td>
                    <td>{{ m.budget ? (m.budget | taka) : '–' }}</td>
                    <td>{{ m.income ? m.savingsRate + '%' : '–' }}</td>
                    <td>{{ m.netWorth | taka }}</td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        </section>
      } @else if (!offline() && !error()) {
        <p class="wl-caption">Loading…</p>
      }
    </div>
  `,
})
export class TrendsPage {
  private readonly api = inject(Api);
  private readonly store = inject(Store);
  readonly monthOptions = [
    { value: '3', label: '3 mo' },
    { value: '6', label: '6 mo' },
    { value: '12', label: '1 yr' },
    { value: '24', label: '2 yr' },
  ];
  readonly months = signal('6');
  readonly data = signal<Trends | null>(null);
  readonly offline = signal(false);
  readonly error = signal<string | null>(null);

  readonly subtitle = computed(() => {
    const m = this.data()?.months;
    return m?.length ? `${m[0].label} to ${m[m.length - 1].label}` : null;
  });

  private short(m: TrendMonth): string {
    const [, mm, dd] = m.start.split('-').map(Number);
    // Shifted months (start day ≠ 1) are named by the month they mostly cover.
    return monthName(dd > 15 ? (mm % 12) + 1 : mm, true);
  }

  readonly spend = computed<ChartPoint[]>(() => (this.data()?.months ?? []).map((m) => ({ label: this.short(m), value: m.expense, over: m.budget > 0 && m.expense > m.budget })));
  readonly income = computed<ChartPoint[]>(() => (this.data()?.months ?? []).map((m) => ({ label: this.short(m), value: m.income })));
  readonly netWorth = computed<ChartPoint[]>(() => (this.data()?.months ?? []).map((m) => ({ label: this.short(m), value: m.netWorth })));
  readonly lastNetWorth = computed(() => this.data()?.months.at(-1)?.netWorth ?? 0);
  readonly rowsDesc = computed(() => [...(this.data()?.months ?? [])].reverse());

  /** Averages leave out the current, unfinished month. */
  readonly avg = computed(() => {
    const all = this.data()?.months ?? [];
    const done = all.length > 1 ? all.slice(0, -1) : all;
    const n = done.length || 1;
    const income = done.reduce((s, m) => s + m.income, 0);
    const expense = done.reduce((s, m) => s + m.expense, 0);
    return { expense: Math.round(expense / n), net: Math.round((income - expense) / n), rate: income > 0 ? Math.round(((income - expense) / income) * 100) : 0 };
  });

  constructor() {
    effect(() => void this.load(this.months()));
  }

  private async load(months: string): Promise<void> {
    const key = `wl-trends:${this.store.household()?.id ?? ''}:${months}`;
    this.data.set(cacheGet<Trends>(key));
    this.error.set(null);
    try {
      const d = await this.api.get<Trends>(`/reports/trends?months=${months}`);
      if (months !== this.months()) return;
      this.data.set(d);
      this.offline.set(false);
      cacheSet(key, d);
    } catch (e) {
      if (months !== this.months()) return;
      if (e instanceof ApiError && e.offline) this.offline.set(true);
      else this.error.set(errorText(e));
    }
  }
}
