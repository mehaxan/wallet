import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { Router } from '@angular/router';
import { describeSchedule, parseTaka, poishaToInput, todayLocal, type Schedule, type ScheduleFreq, type Template, type TemplateEntry, type TxnType } from '@wallet/shared';
import { errorText, uuid } from '../core/api';
import { Nav } from '../core/nav';
import { Store } from '../core/store';
import { Toasts } from '../core/ui-state';
import { WlAppBar, WlDialog, WlIcon, WlSelect, WlSwitch } from '../ui/ui';

interface EntryForm {
  key: string;
  type: TxnType;
  accountId: string;
  toAccountId: string;
  categoryId: string | null;
  itemId: string | null;
  amountText: string;
  note: string;
  fields: TemplateEntry['fields'];
}

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** Create or edit a template and its schedule (FR-TPL-1 to 3). */
@Component({
  selector: 'wl-template-edit-page',
  imports: [WlAppBar, WlSelect, WlSwitch, WlDialog, WlIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<wl-appbar [title]="isNew() ? 'New template' : 'Edit template'" [back]="true" />
  <div class="wl-page">
    <div class="wl-field">
      <label for="t-name">Name</label>
      <div class="wl-field-box"><input #tn id="t-name" maxlength="60" placeholder="Rent" [value]="name()" (input)="name.set(tn.value)" /></div>
    </div>

    <span class="wl-label">Entries</span>
    @for (e of entries(); track e.key; let i = $index) {
      <section class="wl-card">
        <div class="wl-row-between">
          <span class="wl-card-label">Entry {{ i + 1 }}</span>
          @if (entries().length > 1) {
            <button type="button" class="wl-iconbtn" [attr.aria-label]="'Remove entry ' + (i + 1)" (click)="remove(i)"><wl-icon name="trash" [size]="18" /></button>
          }
        </div>
        <div class="wl-grid-2">
          <div class="wl-field">
            <label [for]="'t-type-' + i">Type</label>
            <div class="wl-field-box">
              <select #ty [id]="'t-type-' + i" class="wl-native" (change)="setType(i, ty.value)">
                <option value="expense" [selected]="e.type === 'expense'">Expense</option>
                <option value="income" [selected]="e.type === 'income'">Income</option>
                <option value="transfer" [selected]="e.type === 'transfer'">Transfer</option>
              </select>
            </div>
          </div>
          <div class="wl-field">
            <label [for]="'t-amt-' + i">Amount</label>
            <div class="wl-field-box"><span class="wl-field-prefix">৳</span><input #am [id]="'t-amt-' + i" inputmode="decimal" placeholder="Ask each time" [value]="e.amountText" (input)="update(i, { amountText: am.value })" /></div>
          </div>
        </div>
        <div class="wl-field">
          <label [for]="'t-acc-' + i">{{ e.type === 'transfer' ? 'From' : 'Account' }}</label>
          <div class="wl-field-box">
            <select #ac [id]="'t-acc-' + i" class="wl-native" (change)="update(i, { accountId: ac.value })">
              <option value="" [selected]="!e.accountId">Ask each time</option>
              @for (a of store.moneyAccounts(); track a.id) {
                <option [value]="a.id" [selected]="a.id === e.accountId">{{ a.name }}</option>
              }
              @if (store.loans().length) {
                <optgroup label="Loans and dues">
                  @for (a of store.loans(); track a.id) {
                    <option [value]="a.id" [selected]="a.id === e.accountId">{{ a.name }}</option>
                  }
                </optgroup>
              }
            </select>
          </div>
        </div>
        @if (e.type === 'transfer') {
          <div class="wl-field">
            <label [for]="'t-to-' + i">To</label>
            <div class="wl-field-box">
              <select #to [id]="'t-to-' + i" class="wl-native" (change)="update(i, { toAccountId: to.value })">
                <option value="" [selected]="!e.toAccountId">Choose</option>
                @for (a of store.moneyAccounts(); track a.id) {
                  <option [value]="a.id" [selected]="a.id === e.toAccountId">{{ a.name }}</option>
                }
                @if (store.loans().length) {
                  <optgroup label="Loans and dues">
                    @for (a of store.loans(); track a.id) {
                      <option [value]="a.id" [selected]="a.id === e.toAccountId">{{ a.name }}</option>
                    }
                  </optgroup>
                }
              </select>
            </div>
          </div>
        } @else {
          <wl-select label="Category" [options]="categoryOptions(e.type)" [value]="e.categoryId" (valueChange)="update(i, { categoryId: $event, itemId: null, fields: {} })" />
          @if (e.categoryId && itemOptions(e.categoryId).length) {
            <wl-select label="Item" placeholder="Optional" [options]="itemOptions(e.categoryId)" [value]="e.itemId" (valueChange)="update(i, { itemId: $event })" />
          }
        }
        <div class="wl-field">
          <label [for]="'t-note-' + i">Note</label>
          <div class="wl-field-box"><input #nt [id]="'t-note-' + i" [value]="e.note" (input)="update(i, { note: nt.value })" /></div>
        </div>
      </section>
    }
    <button type="button" class="wl-btn" (click)="add()"><wl-icon name="plus" [size]="18" /> Add entry</button>

    <span class="wl-label">Repeats</span>
    <div class="wl-field">
      <label for="t-freq">How often</label>
      <div class="wl-field-box">
        <select #fq id="t-freq" class="wl-native" (change)="setFreq(fq.value)">
          <option value="none" [selected]="freq() === 'none'">Doesn't repeat</option>
          <option value="weekly" [selected]="freq() === 'weekly'">Every week</option>
          <option value="monthly" [selected]="freq() === 'monthly'">Every month</option>
          <option value="every_n_days" [selected]="freq() === 'every_n_days'">Every few days</option>
        </select>
      </div>
    </div>
    @if (freq() !== 'none') {
      <div class="wl-grid-2">
        @switch (freq()) {
          @case ('weekly') {
            <div class="wl-field">
              <label for="t-wd">On</label>
              <div class="wl-field-box">
                <select #wd id="t-wd" class="wl-native" (change)="weekday.set(+wd.value)">
                  @for (d of weekdays; track $index) {
                    <option [value]="$index" [selected]="$index === weekday()">{{ d }}</option>
                  }
                </select>
              </div>
            </div>
          }
          @case ('monthly') {
            <div class="wl-field">
              <label for="t-day">Day of month</label>
              <div class="wl-field-box"><input #dy id="t-day" type="number" min="1" max="31" inputmode="numeric" [value]="day()" (input)="day.set(+dy.value)" /></div>
              <span class="wl-field-help">31 means the last day.</span>
            </div>
          }
          @default {
            <div class="wl-field">
              <label for="t-every">Every how many days</label>
              <div class="wl-field-box"><input #ev id="t-every" type="number" min="1" max="366" inputmode="numeric" [value]="everyDays()" (input)="everyDays.set(+ev.value)" /></div>
            </div>
          }
        }
        <div class="wl-field">
          <label for="t-start">Starting</label>
          <div class="wl-field-box"><input #st id="t-start" type="date" [value]="startDate()" (change)="st.value && startDate.set(st.value)" /></div>
        </div>
      </div>
      @if (schedule(); as s) {
        <p class="wl-caption">{{ describe(s) }}</p>
      }
      <div class="wl-row-between">
        <div><div class="wl-menu-title">Add automatically</div><div class="wl-caption">Posted at 8:00 am on each date. Otherwise it shows as due for you to confirm.</div></div>
        <wl-switch label="Add automatically" [checked]="autoPost()" (checkedChange)="autoPost.set($event)" />
      </div>
    }

    @if (error()) {
      <p class="wl-error-text" role="alert">{{ error() }}</p>
    }
    <button type="button" class="wl-btn wl-btn-primary wl-btn-block" [disabled]="saving()" (click)="save()">Save template</button>
    @if (!isNew()) {
      <button type="button" class="wl-btn wl-btn-danger wl-btn-block" (click)="confirmDelete.set(true)">Delete template</button>
    }
  </div>
  <wl-dialog [open]="confirmDelete()" title="Delete this template?" confirmLabel="Delete" [destructive]="true" (confirmed)="remove_()" (cancelled)="confirmDelete.set(false)">
    Entries already added from it stay.
  </wl-dialog>`,
})
export class TemplateEditPage {
  readonly store = inject(Store);
  private readonly toasts = inject(Toasts);
  private readonly router = inject(Router);
  private readonly nav = inject(Nav);
  readonly id = input.required<string>();
  readonly weekdays = WEEKDAYS;

  readonly name = signal('');
  readonly entries = signal<EntryForm[]>([this.blank()]);
  readonly freq = signal<ScheduleFreq | 'none'>('none');
  readonly weekday = signal(5);
  readonly day = signal(1);
  readonly everyDays = signal(7);
  readonly startDate = signal(todayLocal());
  readonly autoPost = signal(false);
  readonly error = signal<string | null>(null);
  readonly saving = signal(false);
  readonly confirmDelete = signal(false);
  private loadedId: string | null = null;

  readonly isNew = computed(() => this.id() === 'new');
  readonly existing = computed(() => this.store.templatesAll().find((t) => t.id === this.id()) ?? null);
  readonly schedule = computed<Schedule | null>(() => {
    const f = this.freq();
    if (f === 'none') return null;
    const s: Schedule = { freq: f, startDate: this.startDate() };
    if (f === 'weekly') s.weekday = this.weekday();
    else if (f === 'monthly') s.day = Math.min(31, Math.max(1, this.day() || 1));
    else s.everyDays = Math.min(366, Math.max(1, this.everyDays() || 1));
    return s;
  });

  constructor() {
    effect(() => {
      const t = this.existing();
      if (t && this.loadedId !== t.id) untracked(() => this.load(t));
    });
  }

  private blank(): EntryForm {
    return { key: uuid(), type: 'expense', accountId: '', toAccountId: '', categoryId: null, itemId: null, amountText: '', note: '', fields: {} };
  }

  private load(t: Template): void {
    this.loadedId = t.id;
    this.name.set(t.name);
    this.entries.set(t.entries.map((e) => ({
      key: uuid(), type: e.type, accountId: e.accountId ?? '', toAccountId: e.toAccountId ?? '', categoryId: e.categoryId, itemId: e.itemId,
      amountText: e.amount ? poishaToInput(e.amount) : '', note: e.note ?? '', fields: e.fields ?? {},
    })));
    const s = t.schedule;
    this.freq.set(s?.freq ?? 'none');
    if (s?.weekday !== undefined) this.weekday.set(s.weekday);
    if (s?.day !== undefined) this.day.set(s.day);
    if (s?.everyDays !== undefined) this.everyDays.set(s.everyDays);
    if (s) this.startDate.set(s.startDate);
    this.autoPost.set(t.autoPost);
  }

  setFreq(v: string): void {
    this.freq.set(v as ScheduleFreq | 'none');
  }

  describe(s: Schedule): string {
    return describeSchedule(s);
  }

  categoryOptions(type: TxnType) {
    const kind = type === 'income' ? 'income' : 'expense';
    const cats = this.store.categories();
    return cats.filter((c) => c.kind === kind && !cats.some((k) => k.parentId === c.id)).map((c) => ({ value: c.id, label: this.store.categoryPath(c.id) }));
  }

  itemOptions(categoryId: string) {
    return this.store.items().filter((i) => i.categoryId === categoryId).map((i) => ({ value: i.id, label: i.name }));
  }

  update(i: number, patch: Partial<EntryForm>): void {
    this.entries.update((es) => es.map((e, j) => (j === i ? { ...e, ...patch } : e)));
  }

  setType(i: number, v: string): void {
    this.update(i, { type: v as TxnType, categoryId: null, itemId: null, fields: {}, toAccountId: '' });
  }

  add(): void {
    this.entries.update((es) => [...es, this.blank()]);
  }

  remove(i: number): void {
    this.entries.update((es) => es.filter((_, j) => j !== i));
  }

  async save(): Promise<void> {
    const name = this.name().trim();
    if (!name) return void this.error.set('Give the template a name');
    const entries: TemplateEntry[] = [];
    for (const [i, e] of this.entries().entries()) {
      const amount = e.amountText.trim() ? parseTaka(e.amountText) : 0;
      if (amount === null || amount < 0) return void this.error.set(`Entry ${i + 1}: the amount is not valid`);
      if (e.type === 'transfer' && e.toAccountId && e.toAccountId === e.accountId) return void this.error.set(`Entry ${i + 1}: from and to must differ`);
      entries.push({
        type: e.type, amount, accountId: e.accountId || null, toAccountId: e.type === 'transfer' ? e.toAccountId || null : null,
        categoryId: e.type === 'transfer' ? null : e.categoryId, itemId: e.type === 'transfer' ? null : e.itemId, fields: e.fields, note: e.note.trim() || null,
      });
    }
    if (!entries.length) return void this.error.set('Add at least one entry');
    const schedule = this.schedule();
    const body = { name, entries, schedule, autoPost: !!schedule && this.autoPost() };
    this.saving.set(true);
    try {
      if (this.isNew()) {
        const id = uuid();
        await this.store.mutate((api) => api.post('/templates', { id, ...body }));
        void this.router.navigate(['/templates'], { replaceUrl: true });
      } else {
        await this.store.mutate((api) => api.patch(`/templates/${this.id()}`, body));
        this.nav.back('/templates');
      }
      this.toasts.show('Template saved');
    } catch (e) {
      this.error.set(errorText(e));
    } finally {
      this.saving.set(false);
    }
  }

  async remove_(): Promise<void> {
    this.confirmDelete.set(false);
    try {
      await this.store.mutate((api) => api.delete(`/templates/${this.id()}`));
      this.toasts.show('Template deleted');
      void this.router.navigate(['/templates'], { replaceUrl: true });
    } catch (e) {
      this.toasts.error(errorText(e));
    }
  }
}
