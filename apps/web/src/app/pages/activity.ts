import { afterNextRender, ChangeDetectionStrategy, Component, computed, ElementRef, inject, input, signal, viewChild } from '@angular/core';
import { Router } from '@angular/router';
import { addDays, formatRelativeDay, monthPeriod, shiftMonth, todayLocal, type Period, type Transaction } from '@wallet/shared';
import { errorText } from '../core/api';
import { Store } from '../core/store';
import { Toasts } from '../core/ui-state';
import { WlTxnRow } from '../ui/txn-row';
import { TakaPipe, WlAppBar, WlChips, WlEmpty, WlIcon, WlSelect } from '../ui/ui';

type Range = 'month' | 'last' | 'all' | 'custom';

const OFFLINE_DAYS = 90;
const PAGE = 300;

/** All entries by day, with filters and search (FR-TXN-6). */
@Component({
  selector: 'wl-activity-page',
  imports: [WlAppBar, WlChips, WlSelect, WlEmpty, WlIcon, WlTxnRow, TakaPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<wl-appbar [title]="search() ? 'Search' : 'Activity'" [subtitle]="subtitle()">
    <button type="button" class="wl-iconbtn" [attr.aria-expanded]="showFilters()" aria-label="Filters" (click)="showFilters.set(!showFilters())"><wl-icon name="filter" [size]="22" /></button>
  </wl-appbar>
  <div class="wl-page">
    <div class="wl-field">
      <label for="q" hidden>Search</label>
      <div class="wl-field-box">
        <wl-icon name="search" cls="wl-muted" />
        <input #qi id="q" type="search" aria-label="Search entries" placeholder="Search notes, items, places, tags" autocomplete="off" [value]="q()" (input)="q.set(qi.value)" />
      </div>
    </div>

    <wl-chips [options]="rangeOptions" [value]="range()" (valueChange)="setRange($event)" [clearable]="false" label="When" />
    @if (range() === 'custom') {
      <div class="wl-grid-2">
        <div class="wl-field"><label for="from">From</label><div class="wl-field-box"><input #fi id="from" type="date" [value]="from()" (change)="from.set(fi.value)" /></div></div>
        <div class="wl-field"><label for="to">To</label><div class="wl-field-box"><input #ti id="to" type="date" [value]="to()" (change)="to.set(ti.value)" /></div></div>
      </div>
    }

    @if (showFilters()) {
      <div class="wl-stack">
        <wl-chips label="Type" [options]="typeOptions" [value]="type()" (valueChange)="type.set($event)" />
        <wl-select label="Account" placeholder="All accounts" [options]="accountOptions()" [value]="accountId()" (valueChange)="accountId.set($event)" />
        <wl-select label="Category" placeholder="All categories" [options]="categoryOptions()" [value]="categoryId()" (valueChange)="categoryId.set($event)" />
        @if (store.members().length > 1) {
          <wl-select label="Added by" placeholder="Everyone" [options]="memberOptions()" [value]="memberId()" (valueChange)="memberId.set($event)" />
        }
        @if (filterCount()) {
          <button type="button" class="wl-btn wl-btn-ghost wl-more-toggle" (click)="clear()">Clear filters</button>
        }
      </div>
    }

    <div class="wl-card-row">
      <div class="wl-card"><span class="wl-card-label">Spent</span><span class="wl-amount wl-amount-lg">{{ totals().expense | taka }}</span></div>
      <div class="wl-card"><span class="wl-card-label">Received</span><span class="wl-amount wl-amount-lg">{{ totals().income | taka }}</span></div>
    </div>

    @for (d of days(); track d.date) {
      <section class="wl-section">
        <div class="wl-section-head">
          <span class="wl-section-title">{{ d.label }}</span>
          @if (d.spent) {
            <span class="wl-section-total"><span class="wl-amount">{{ d.spent | taka }}</span></span>
          }
        </div>
        <div class="wl-list">
          @for (t of d.rows; track t.id) {
            <wl-txn-row [txn]="t" (pressed)="open($event)" />
          }
        </div>
      </section>
    } @empty {
      <wl-empty [icon]="q() || filterCount() ? 'search' : 'activity'" [title]="q() || filterCount() ? 'Nothing matches' : 'No entries yet'"
        [body]="q() || filterCount() ? 'Try a different word or clear the filters.' : 'Entries you and your family add show up here.'" />
    }

    @if (more()) {
      <button type="button" class="wl-btn" (click)="limit.set(limit() + page)">Show more</button>
    }
    @if (canLoadOlder()) {
      <button type="button" class="wl-btn" [disabled]="loadingOlder()" (click)="loadOlder()">{{ loadingOlder() ? 'Loading…' : 'Load older entries' }}</button>
      <p class="wl-caption">This device keeps the last {{ offlineDays }} days. Older entries load from the server.</p>
    }
  </div>`,
})
export class ActivityPage {
  readonly store = inject(Store);
  private readonly router = inject(Router);
  private readonly toasts = inject(Toasts);
  /** Route data: true on /search. */
  readonly search = input(false);
  readonly today = todayLocal();
  readonly page = PAGE;
  readonly offlineDays = OFFLINE_DAYS;
  private readonly qInput = viewChild<ElementRef<HTMLInputElement>>('qi');

  readonly rangeOptions = [
    { value: 'month', label: 'This month' },
    { value: 'last', label: 'Last month' },
    { value: 'all', label: 'All' },
    { value: 'custom', label: 'Dates' },
  ];
  readonly typeOptions = [
    { value: 'expense', label: 'Expenses' },
    { value: 'income', label: 'Income' },
    { value: 'transfer', label: 'Transfers' },
  ];

  readonly q = signal('');
  readonly range = signal<Range>('month');
  readonly from = signal(addDays(this.today, -30));
  readonly to = signal(this.today);
  readonly type = signal<string | null>(null);
  readonly accountId = signal<string | null>(null);
  readonly categoryId = signal<string | null>(null);
  readonly memberId = signal<string | null>(null);
  readonly showFilters = signal(false);
  readonly limit = signal(PAGE);
  readonly loadingOlder = signal(false);
  readonly loadedOlderFor = signal<string | null>(null);

  readonly filterCount = computed(() => [this.type(), this.accountId(), this.categoryId(), this.memberId()].filter(Boolean).length);
  readonly accountOptions = computed(() => this.store.accountsAll().map((a) => ({ value: a.id, label: a.name })));
  readonly categoryOptions = computed(() => this.store.categories().map((c) => ({ value: c.id, label: this.store.categoryPath(c.id) })));
  readonly memberOptions = computed(() => this.store.members().map((m) => ({ value: m.userId, label: m.name })));

  readonly period = computed<Period | null>(() => {
    const start = this.store.household()?.monthStartDay ?? 1;
    const month = monthPeriod(this.today, start);
    switch (this.range()) {
      case 'month':
        return month;
      case 'last':
        return shiftMonth(month, -1, start);
      case 'custom':
        return this.from() && this.to() && this.from() <= this.to() ? { start: this.from(), end: addDays(this.to(), 1) } : null;
      default:
        return null;
    }
  });

  readonly subtitle = computed(() => {
    const n = this.filtered().length;
    return `${n} ${n === 1 ? 'entry' : 'entries'}`;
  });

  /** Words a person might search for in an entry. */
  private haystack(t: Transaction): string {
    const s = this.store;
    const parts = [t.note, t.forWhom, t.occasion, ...t.tags, s.accountById().get(t.accountId)?.name, s.accountById().get(t.toAccountId ?? '')?.name];
    if (t.categoryId) parts.push(s.categoryPath(t.categoryId));
    if (t.itemId) parts.push(s.itemById().get(t.itemId)?.name);
    for (const v of Object.values(t.fields)) if (v !== null && typeof v !== 'number') parts.push(String(v));
    return parts.filter(Boolean).join(' ').toLowerCase();
  }

  readonly filtered = computed(() => {
    const p = this.period();
    const words = this.q().trim().toLowerCase().split(/\s+/).filter(Boolean);
    const type = this.type();
    const acct = this.accountId();
    const cat = this.categoryId();
    const member = this.memberId();
    const cats = this.store.categoryById();
    return this.store.transactions().filter((t) => {
      if (p && (t.localDate < p.start || t.localDate >= p.end)) return false;
      if (type && t.type !== type) return false;
      if (acct && t.accountId !== acct && t.toAccountId !== acct) return false;
      if (cat && t.categoryId !== cat && cats.get(t.categoryId ?? '')?.parentId !== cat) return false;
      if (member && t.createdBy !== member) return false;
      if (words.length) {
        const h = this.haystack(t);
        if (!words.every((w) => h.includes(w))) return false;
      }
      return true;
    });
  });

  readonly totals = computed(() => {
    let income = 0;
    let expense = 0;
    for (const t of this.filtered()) {
      if (t.type === 'income') income += t.amount;
      else if (t.type === 'expense') expense += t.amount;
    }
    return { income, expense };
  });

  readonly days = computed(() => {
    const out: { date: string; label: string; spent: number; rows: Transaction[] }[] = [];
    for (const t of this.filtered().slice(0, this.limit())) {
      let d = out[out.length - 1];
      if (!d || d.date !== t.localDate) out.push((d = { date: t.localDate, label: formatRelativeDay(t.localDate, this.today), spent: 0, rows: [] }));
      d.rows.push(t);
      if (t.type === 'expense') d.spent += t.amount;
    }
    return out;
  });

  readonly more = computed(() => this.filtered().length > this.limit());

  /** The range reaches past what this device keeps. */
  readonly canLoadOlder = computed(() => {
    const window = addDays(this.today, -OFFLINE_DAYS);
    const p = this.period();
    const key = `${p?.start ?? ''}|${p?.end ?? ''}`;
    return (!p || p.start < window) && this.loadedOlderFor() !== key;
  });

  constructor() {
    afterNextRender(() => {
      if (this.search()) {
        this.range.set('all');
        this.qInput()?.nativeElement.focus();
      }
    });
  }

  setRange(v: string | null): void {
    this.range.set((v as Range) ?? 'month');
    this.limit.set(PAGE);
  }

  clear(): void {
    this.type.set(null);
    this.accountId.set(null);
    this.categoryId.set(null);
    this.memberId.set(null);
  }

  async loadOlder(): Promise<void> {
    const p = this.period();
    const window = addDays(this.today, -OFFLINE_DAYS);
    const params: Record<string, string> = { to: window, limit: '500' };
    if (p) params['from'] = p.start;
    this.loadingOlder.set(true);
    try {
      const rows = await this.store.fetchRange(params);
      this.loadedOlderFor.set(`${p?.start ?? ''}|${p?.end ?? ''}`);
      if (!rows.length) this.toasts.show('No older entries');
    } catch (e) {
      this.toasts.error(errorText(e));
    } finally {
      this.loadingOlder.set(false);
    }
  }

  open(t: Transaction): void {
    if (this.store.txnStatus().get(t.id) === 'failed') void this.router.navigateByUrl('/more/sync');
    else void this.router.navigate(['/entry', t.id]);
  }
}
