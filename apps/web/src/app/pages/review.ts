import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { addDays, formatDay, formatTaka, parseTaka, poishaToInput, todayLocal, type Period } from '@wallet/shared';
import { Api, ApiError, errorText } from '../core/api';
import { Store } from '../core/store';
import { Toasts } from '../core/ui-state';
import { TakaPipe, WlAmount, WlAppBar, WlBanner, WlBudgetBar, WlIcon } from '../ui/ui';

interface WeekCategory {
  categoryId: string | null;
  name: string;
  system: string | null;
  thisWeek: number;
  usual: number;
}

interface Week {
  week: Period;
  spent: number;
  usual: number;
  untracked: number;
  notable: (WeekCategory & { diff: number }) | null;
  watch: { categoryId: string; name: string; spent: number; limit: number | null }[];
  limitThisWeek: number | null;
  categories: WeekCategory[];
  review: { reviewedBy: string; reviewedAt: string; nextWeekLimit: number | null; note: string | null } | null;
}

/** Weekly review (FR-RPT-6, FR-HAB-3): this week against a usual week, and a limit for the next. */
@Component({
  selector: 'wl-review-page',
  imports: [RouterLink, WlAppBar, WlAmount, WlBanner, WlBudgetBar, WlIcon, TakaPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <wl-appbar title="Weekly review" [back]="true" [subtitle]="label()">
      <button type="button" class="wl-iconbtn" aria-label="Previous week" (click)="shift(-1)"><wl-icon name="chevronLeft" [size]="22" /></button>
      <button type="button" class="wl-iconbtn" aria-label="Next week" [disabled]="offset() >= 0" (click)="shift(1)"><wl-icon name="chevronRight" [size]="22" /></button>
    </wl-appbar>
    <div class="wl-page wl-page-narrow">
      @if (offline()) {
        <wl-banner tone="warning" icon="offline" title="Offline">The weekly review needs a connection.</wl-banner>
      } @else if (error()) {
        <wl-banner tone="danger" icon="alert" title="Couldn't load the week">{{ error() }}</wl-banner>
      }

      @if (week(); as w) {
        <section class="wl-hero" aria-label="This week">
          <span class="wl-card-label">Spent this week</span>
          <wl-amount [value]="w.spent" size="hero" [decimals]="false" />
          <span class="wl-card-delta">
            A usual week is {{ w.usual | taka }}
            @if (w.usual) {
              · <b [class.up]="w.spent < w.usual" [class.down]="w.spent > w.usual">{{ usualText() }}</b>
            }
          </span>
        </section>

        @if (w.limitThisWeek !== null) {
          <wl-banner [tone]="w.spent <= w.limitThisWeek ? 'success' : 'warning'" [icon]="w.spent <= w.limitThisWeek ? 'check' : 'alert'" title="This week's limit">
            You set {{ w.limitThisWeek | taka }}.
            {{ w.spent <= w.limitThisWeek ? (w.limitThisWeek - w.spent | taka) + ' to spare.' : (w.spent - w.limitThisWeek | taka) + ' over.' }}
          </wl-banner>
        }

        @if (w.notable; as n) {
          <wl-banner tone="info" icon="info" title="Notable change">{{ notableText() }}</wl-banner>
        }

        @if (w.untracked) {
          <wl-banner tone="neutral" icon="cash" title="Untracked cash">{{ w.untracked | taka }} went missing from cash counts this week.</wl-banner>
        }

        @if (w.watch.length) {
          <section class="wl-section" aria-labelledby="rv-watch">
            <div class="wl-section-head"><span class="wl-section-title" id="rv-watch">Budgets to watch this month</span><a class="wl-caption" routerLink="/budgets">Budgets</a></div>
            <div class="wl-card wl-stack">
              @for (b of w.watch; track b.categoryId) {
                <wl-budget-bar [name]="b.name" [spent]="b.spent" [limit]="b.limit ?? 0" />
              }
            </div>
          </section>
        }

        <section class="wl-section" aria-labelledby="rv-cats">
          <div class="wl-section-head"><span class="wl-section-title" id="rv-cats">Where it went</span></div>
          <div class="wl-list">
            @for (c of w.categories; track c.categoryId ?? c.name) {
              <div class="wl-prow">
                <span class="wl-prow-main">
                  <span class="wl-prow-name">{{ c.name }}</span>
                  <span class="wl-prow-meta">Usually {{ c.usual | taka }}</span>
                </span>
                <span class="wl-prow-price">
                  <wl-amount [value]="c.thisWeek" [colored]="false" />
                  @if (c.usual) {
                    <span class="wl-trend" [class.up]="c.thisWeek > c.usual" [class.down]="c.thisWeek < c.usual" [class.same]="c.thisWeek === c.usual">{{ trend(c) }}</span>
                  }
                </span>
              </div>
            } @empty {
              <div class="wl-list-empty">No spending this week</div>
            }
          </div>
        </section>

        <section class="wl-card wl-stack" aria-labelledby="rv-next">
          <span class="wl-card-label" id="rv-next">Next week</span>
          @if (w.review; as r) {
            <span class="wl-caption">Reviewed by {{ reviewer() }} on {{ reviewedOn() }}.</span>
          }
          <div class="wl-field wl-field-amount" [class.wl-field-error]="!!formError()">
            <label for="rv-limit">Limit for next week (optional)</label>
            <div class="wl-field-box">
              <span class="wl-field-prefix">৳</span>
              <input id="rv-limit" inputmode="decimal" autocomplete="off" [placeholder]="suggested()" [value]="limitText()" (input)="limitText.set($any($event.target).value)" />
            </div>
            <span class="wl-field-help">{{ formError() ?? 'A soft target. Home shows how the week is going.' }}</span>
          </div>
          <div class="wl-field">
            <label for="rv-note">Note</label>
            <textarea id="rv-note" class="wl-textarea" maxlength="500" placeholder="Anything to remember next week" [value]="note()" (input)="note.set($any($event.target).value)"></textarea>
          </div>
          <button type="button" class="wl-btn wl-btn-primary wl-btn-block" [disabled]="saving() || offline()" (click)="save()">{{ w.review ? 'Update review' : 'Save review' }}</button>
        </section>
      } @else if (!offline() && !error()) {
        <p class="wl-caption">Loading…</p>
      }
    </div>
  `,
})
export class ReviewPage {
  private readonly api = inject(Api);
  private readonly store = inject(Store);
  private readonly toasts = inject(Toasts);
  private readonly today = todayLocal();
  readonly offset = signal(0);
  readonly week = signal<Week | null>(null);
  readonly offline = signal(false);
  readonly error = signal<string | null>(null);
  readonly limitText = signal('');
  readonly note = signal('');
  readonly saving = signal(false);
  readonly formError = signal<string | null>(null);

  private readonly date = computed(() => addDays(this.today, 7 * this.offset()));

  readonly label = computed(() => {
    const w = this.week()?.week;
    if (!w) return null;
    const y = Number(this.today.slice(0, 4));
    return `${formatDay(w.start, y)} – ${formatDay(addDays(w.end, -1), y)}`;
  });

  readonly usualText = computed(() => {
    const w = this.week();
    if (!w?.usual) return '';
    const d = w.spent - w.usual;
    if (!d) return 'right on usual';
    return `${formatTaka(Math.abs(d))} ${d > 0 ? 'more' : 'less'}`;
  });

  readonly notableText = computed(() => {
    const n = this.week()?.notable;
    if (!n) return '';
    if (!n.usual) return `${n.name}: ${formatTaka(n.thisWeek)} this week, usually nothing.`;
    return `${n.name} ${formatTaka(Math.abs(n.diff))} ${n.diff > 0 ? 'more' : 'less'} than usual.`;
  });

  readonly suggested = computed(() => {
    const u = this.week()?.usual;
    return u ? poishaToInput(Math.round(u / 10000) * 10000) : '0';
  });

  readonly reviewer = computed(() => this.store.memberName(this.week()?.review?.reviewedBy));
  readonly reviewedOn = computed(() => {
    const at = this.week()?.review?.reviewedAt;
    return at ? formatDay(at.slice(0, 10), Number(this.today.slice(0, 4))) : '';
  });

  constructor() {
    effect(() => void this.load(this.date()));
  }

  trend(c: WeekCategory): string {
    if (c.thisWeek === c.usual) return 'Same';
    const pct = Math.round((Math.abs(c.thisWeek - c.usual) / c.usual) * 100);
    return `${c.thisWeek > c.usual ? '↑' : '↓'} ${pct}%`;
  }

  shift(n: number): void {
    this.offset.update((o) => Math.min(0, o + n));
  }

  private async load(date: string): Promise<void> {
    this.error.set(null);
    try {
      const w = await this.api.get<Week>(`/reports/week?date=${date}`);
      if (date !== this.date()) return;
      this.week.set(w);
      this.offline.set(false);
      this.limitText.set(w.review?.nextWeekLimit ? poishaToInput(w.review.nextWeekLimit) : '');
      this.note.set(w.review?.note ?? '');
    } catch (e) {
      if (date !== this.date()) return;
      this.week.set(null);
      if (e instanceof ApiError && e.offline) this.offline.set(true);
      else this.error.set(errorText(e));
    }
  }

  async save(): Promise<void> {
    const w = this.week();
    if (!w) return;
    const text = this.limitText().trim();
    const limit = text ? parseTaka(text) : null;
    if (text && (limit === null || limit < 0)) {
      this.formError.set('Enter an amount in taka, like 3000');
      return;
    }
    this.formError.set(null);
    this.saving.set(true);
    try {
      await this.api.post('/reports/week', { weekStart: w.week.start, nextWeekLimit: limit, note: this.note().trim() || null });
      this.toasts.show('Review saved');
      await this.load(this.date());
    } catch (e) {
      this.formError.set(errorText(e));
    } finally {
      this.saving.set(false);
    }
  }
}
