import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { describeSchedule, dueDates, formatDay, formatTaka, todayLocal, type Template } from '@wallet/shared';
import { errorText } from '../core/api';
import { Store, type LineDraft } from '../core/store';
import { Toasts } from '../core/ui-state';
import { WlAppBar, WlBanner, WlEmpty, WlIcon } from '../ui/ui';
import { LAST_ACCOUNT_KEY } from './add';

interface Due {
  tpl: Template;
  date: string;
  more: number;
}

/** Templates for repeated entries, and recurring ones that are due (FR-TPL-1 to 3). */
@Component({
  selector: 'wl-templates-page',
  imports: [WlAppBar, WlBanner, WlEmpty, WlIcon, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<wl-appbar title="Templates" [back]="true" subtitle="Repeated and recurring entries">
    <a class="wl-iconbtn" routerLink="/templates/new" aria-label="New template"><wl-icon name="plus" [size]="22" /></a>
  </wl-appbar>
  <div class="wl-page">
    @if (due().length) {
      <section class="wl-stack">
        <span class="wl-label">Due</span>
        @for (d of due(); track d.tpl.id) {
          <wl-banner tone="warning" icon="calendar" [title]="d.tpl.name + ' is due ' + day(d.date)">
            {{ total(d.tpl) }}{{ d.more ? ' · ' + d.more + ' more missed' : '' }}
            <div class="wl-row" style="margin-top: 8px">
              <button type="button" class="wl-btn wl-btn-primary" [disabled]="busy() === d.tpl.id" (click)="addNow(d)">Add now</button>
              <button type="button" class="wl-btn" [disabled]="busy() === d.tpl.id" (click)="skip(d)">Skip</button>
            </div>
          </wl-banner>
        }
      </section>
    }

    @if (store.templates().length) {
      <div class="wl-menu-list">
        @for (t of store.templates(); track t.id) {
          <div class="wl-menu">
            <a class="wl-menu-main" [routerLink]="['/templates', t.id]" style="text-decoration: none; color: inherit">
              <span class="wl-menu-title">{{ t.name }}</span>
              <span class="wl-menu-sub">{{ meta(t) }}</span>
            </a>
            @if (t.autoPost && t.schedule) {
              <span class="wl-chip wl-chip-brand">Auto</span>
            }
            <button type="button" class="wl-btn" [disabled]="busy() === t.id" (click)="use(t)">Use</button>
          </div>
        }
      </div>
    } @else {
      <wl-empty icon="copy" title="No templates yet" body="Save entries you repeat, like rent or a weekly bazaar, and add them with one tap.">
        <a class="wl-btn wl-btn-primary" routerLink="/templates/new">New template</a>
      </wl-empty>
    }
  </div>`,
})
export class TemplatesPage {
  readonly store = inject(Store);
  private readonly toasts = inject(Toasts);
  private readonly router = inject(Router);
  readonly today = todayLocal();
  readonly busy = signal<string | null>(null);

  /** Recurring templates with dates not yet posted or skipped. Auto-post ones are handled by the server. */
  readonly due = computed<Due[]>(() => {
    const out: Due[] = [];
    for (const tpl of this.store.templates()) {
      if (!tpl.schedule || tpl.autoPost) continue;
      const dates = dueDates(tpl.schedule, tpl.handledThrough, this.today);
      if (dates.length) out.push({ tpl, date: dates[0], more: dates.length - 1 });
    }
    return out.sort((a, b) => a.date.localeCompare(b.date));
  });

  day(d: string): string {
    return d === this.today ? 'today' : formatDay(d);
  }

  total(t: Template): string {
    const sum = t.entries.reduce((s, e) => s + (e.type === 'income' ? e.amount : e.type === 'expense' ? -e.amount : 0), 0);
    const open = t.entries.some((e) => !e.amount);
    return `${t.entries.length} ${t.entries.length === 1 ? 'entry' : 'entries'} · ${formatTaka(sum, { signed: true })}${open ? ' + amounts to fill' : ''}`;
  }

  meta(t: Template): string {
    return [t.schedule ? describeSchedule(t.schedule) : 'Use any time', this.total(t)].join(' · ');
  }

  /** Entries ready to save as they are, or null when one needs an amount or account. */
  private lines(t: Template): LineDraft[] | null {
    const last = localStorage.getItem(LAST_ACCOUNT_KEY);
    const fallback = this.store.accounts().find((a) => a.id === last)?.id ?? this.store.moneyAccounts()[0]?.id ?? null;
    const out: LineDraft[] = [];
    for (const e of t.entries) {
      const accountId = e.accountId ?? fallback;
      if (!e.amount || !accountId || (e.type === 'transfer' ? !e.toAccountId : !e.categoryId)) return null;
      out.push({
        type: e.type, amount: e.amount, accountId, toAccountId: e.toAccountId, categoryId: e.categoryId, itemId: e.itemId, fields: e.fields,
        fieldVersion: this.store.categoryById().get(e.categoryId ?? '')?.fieldVersion ?? 0, note: e.note, templateId: t.id,
      });
    }
    return out;
  }

  private async post(t: Template, date: string): Promise<boolean> {
    const lines = this.lines(t);
    if (!lines) {
      void this.router.navigate(['/add'], { queryParams: { template: t.id } });
      return false;
    }
    const { ids } = await this.store.saveCart(lines, date, `Add ${t.name}`);
    this.toasts.show(`Added ${t.name}`, { actionLabel: 'Undo', action: () => void this.store.deleteTxns(ids) });
    return true;
  }

  async use(t: Template): Promise<void> {
    this.busy.set(t.id);
    try {
      await this.post(t, this.today);
    } catch (e) {
      this.toasts.error(errorText(e));
    } finally {
      this.busy.set(null);
    }
  }

  async addNow(d: Due): Promise<void> {
    this.busy.set(d.tpl.id);
    try {
      if (!this.lines(d.tpl)) {
        // Amounts to fill in: finish on the Add screen, which marks it handled after saving.
        void this.router.navigate(['/add'], { queryParams: { template: d.tpl.id, due: d.date } });
        return;
      }
      await this.post(d.tpl, d.date);
      await this.handled(d, false);
    } catch (e) {
      this.toasts.error(errorText(e));
    } finally {
      this.busy.set(null);
    }
  }

  async skip(d: Due): Promise<void> {
    this.busy.set(d.tpl.id);
    try {
      await this.handled(d, true);
      this.toasts.show(`Skipped ${d.tpl.name} for ${formatDay(d.date)}`);
    } catch (e) {
      this.toasts.error(errorText(e));
    } finally {
      this.busy.set(null);
    }
  }

  private handled(d: Due, skipped: boolean): Promise<unknown> {
    return this.store.mutate((api) => api.post(`/templates/${d.tpl.id}/handled`, { through: d.date, skipped }));
  }
}
