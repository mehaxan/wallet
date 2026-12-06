import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import {
  describeValues, formatDay, formatRelativeDay, formatTaka, formatTime, parseFieldInput, parseTaka, poishaToInput, todayLocal, toLocalDate,
  validateFieldValues, WHY_OPTIONS, type ChangeLogEntry, type FieldValues, type Transaction, type Why,
} from '@wallet/shared';
import { Api, errorText, uuid } from '../core/api';
import { Nav } from '../core/nav';
import { Store } from '../core/store';
import { Toasts } from '../core/ui-state';
import { WlAmount, WlAppBar, WlBanner, WlChips, WlDialog, WlEmpty, WlSelect } from '../ui/ui';

const FIELD_LABELS: Record<string, string> = {
  amount: 'Amount', localDate: 'Date', occurredAt: 'Time', accountId: 'Account', toAccountId: 'To account', categoryId: 'Category', itemId: 'Item',
  fields: 'Details', why: 'Why', forWhom: 'For whom', occasion: 'Occasion', note: 'Note', tags: 'Tags', type: 'Type',
};

/** One entry: details, edit, delete with undo, split, and its history (FR-TXN-3/4). */
@Component({
  selector: 'wl-entry-page',
  imports: [WlAppBar, WlAmount, WlBanner, WlDialog, WlEmpty, WlSelect, WlChips, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<wl-appbar [title]="title()" [back]="true">
    @if (row() && !editing()) {
      <button type="button" class="wl-btn wl-btn-ghost" (click)="startEdit()">Edit</button>
    }
  </wl-appbar>
  @if (row(); as t) {
    <div class="wl-page">
      @if (op()?.status === 'failed') {
        <wl-banner tone="danger" icon="alert" title="Not synced">
          {{ op()!.error }}
          <div class="wl-row" style="margin-top: 8px">
            <button type="button" class="wl-btn" (click)="store.retry(op()!.id)">Retry</button>
            <button type="button" class="wl-btn wl-btn-danger" (click)="store.discard(op()!.id)">Discard change</button>
          </div>
        </wl-banner>
      } @else if (op()) {
        <wl-banner tone="neutral" icon="cloud">Saved on this device. It syncs when you are online.</wl-banner>
      }

      @if (!editing()) {
        <div class="wl-hero">
          <span class="wl-card-label">{{ typeLabel() }}</span>
          <wl-amount [value]="t.amount" [kind]="t.type" size="hero" />
          <span class="wl-caption">{{ when() }}</span>
        </div>
        <div class="wl-menu-list">
          @for (d of details(); track d.label) {
            <div class="wl-menu"><span class="wl-menu-main"><span class="wl-menu-sub">{{ d.label }}</span><span class="wl-menu-title">{{ d.value }}</span></span></div>
          }
        </div>
        <div class="wl-grid-2">
          @if (t.type !== 'transfer' && !t.feeForId) {
            <button type="button" class="wl-btn" (click)="split()">{{ t.splitGroupId ? 'Edit split' : 'Split' }}</button>
          }
          <button type="button" class="wl-btn wl-btn-danger" (click)="confirmDelete.set(true)">Delete</button>
        </div>
      } @else {
        <div class="wl-stack">
          <div class="wl-field wl-field-amount">
            <label for="e-amount">Amount</label>
            <div class="wl-field-box"><span class="wl-field-prefix">৳</span><input #ea id="e-amount" inputmode="decimal" [value]="amountText()" (input)="amountText.set(ea.value)" /></div>
          </div>
          <div class="wl-field">
            <label for="e-date">Date</label>
            <div class="wl-field-box"><input #ed id="e-date" type="date" [max]="today" [value]="date()" (change)="ed.value && date.set(ed.value)" /></div>
          </div>
          <div class="wl-field">
            <label for="e-account">{{ t.type === 'transfer' ? 'From' : 'Account' }}</label>
            <div class="wl-field-box">
              <select #eacc id="e-account" class="wl-native" (change)="accountId.set(eacc.value)">
                @for (a of store.moneyAccounts(); track a.id) {
                  <option [value]="a.id" [selected]="a.id === accountId()">{{ a.name }}</option>
                }
                @if (store.loans().length) {
                  <optgroup label="Loans and dues">
                    @for (a of store.loans(); track a.id) {
                      <option [value]="a.id" [selected]="a.id === accountId()">{{ a.name }}</option>
                    }
                  </optgroup>
                }
              </select>
            </div>
          </div>
          @if (t.type === 'transfer') {
            <div class="wl-field">
              <label for="e-to">To</label>
              <div class="wl-field-box">
                <select #eto id="e-to" class="wl-native" (change)="toAccountId.set(eto.value)">
                  @for (a of store.moneyAccounts(); track a.id) {
                    <option [value]="a.id" [selected]="a.id === toAccountId()">{{ a.name }}</option>
                  }
                  @if (store.loans().length) {
                    <optgroup label="Loans and dues">
                      @for (a of store.loans(); track a.id) {
                        <option [value]="a.id" [selected]="a.id === toAccountId()">{{ a.name }}</option>
                      }
                    </optgroup>
                  }
                </select>
              </div>
            </div>
          } @else {
            <wl-select label="Category" [options]="categoryOptions()" [value]="categoryId()" (valueChange)="setCategory($event)" [clearable]="false" />
            <wl-select label="Item" [options]="itemOptions()" [value]="itemId()" (valueChange)="itemId.set($event)" placeholder="Optional" />
            @for (f of schema().fields; track f.key) {
              @if (f.type === 'choice') {
                <wl-chips [label]="f.label" [options]="choices(f.options)" [value]="fieldInputs()[f.key] || null" (valueChange)="setField(f.key, $event ?? '')" />
              } @else {
                <div class="wl-field">
                  <label [for]="'ef-' + f.key">{{ f.label }}</label>
                  <div class="wl-field-box">
                    @if (f.type === 'money') {<span class="wl-field-prefix">৳</span>}
                    <input #efi [id]="'ef-' + f.key" [type]="f.type === 'date' ? 'date' : 'text'" [attr.inputmode]="['money', 'number', 'count'].includes(f.type) ? 'decimal' : null" [value]="fieldInputs()[f.key] ?? ''" (input)="setField(f.key, efi.value)" />
                  </div>
                </div>
              }
            }
            <wl-chips label="Why" [options]="whyOptions" [value]="why()" (valueChange)="setWhy($event)" />
            <div class="wl-grid-2">
              <div class="wl-field"><label for="e-for">For whom</label><div class="wl-field-box"><input #efw id="e-for" [value]="forWhom()" (input)="forWhom.set(efw.value)" /></div></div>
              <div class="wl-field"><label for="e-occ">Occasion</label><div class="wl-field-box"><input #eoc id="e-occ" [value]="occasion()" (input)="occasion.set(eoc.value)" /></div></div>
            </div>
          }
          <div class="wl-field"><label for="e-note">Note</label><div class="wl-field-box"><input #ent id="e-note" [value]="note()" (input)="note.set(ent.value)" /></div></div>
          <div class="wl-field"><label for="e-tags">Tags</label><div class="wl-field-box"><input #etg id="e-tags" [value]="tags()" (input)="tags.set(etg.value)" /></div></div>
          @if (editError()) {
            <p class="wl-error-text" role="alert">{{ editError() }}</p>
          }
          <div class="wl-grid-2">
            <button type="button" class="wl-btn" (click)="editing.set(false)">Cancel</button>
            <button type="button" class="wl-btn wl-btn-primary" (click)="saveEdit()">Save changes</button>
          </div>
        </div>
      }

      <section class="wl-stack">
        <span class="wl-label">History</span>
        @if (historyError()) {
          <p class="wl-caption">{{ historyError() }}</p>
        } @else if (history() === null) {
          <p class="wl-caption">Loading…</p>
        } @else if (!history()!.length) {
          <p class="wl-caption">No changes yet.</p>
        }
        <div>
          @for (h of history() ?? []; track h.id; let last = $last) {
            <div class="wl-hist" [class.is-last]="last">
              <div class="wl-hist-rail"><span class="wl-avatar" style="width: 28px; height: 28px; font-size: 12px">{{ (h.userName ?? '?').charAt(0).toUpperCase() }}</span></div>
              <div class="wl-hist-main">
                <div class="wl-hist-head"><span class="wl-hist-who">{{ h.userName ?? 'Someone' }}</span><span class="wl-hist-when">{{ at(h.at) }}</span></div>
                <div class="wl-hist-what">{{ describe(h) }}</div>
                @if (h.action === 'update' && h.field) {
                  <div class="wl-hist-change"><span class="wl-hist-from">{{ value(h.field, h.oldValue) }}</span> → {{ value(h.field, h.newValue) }}</div>
                }
              </div>
            </div>
          }
        </div>
      </section>
    </div>
    <wl-dialog [open]="confirmDelete()" title="Delete this entry?" confirmLabel="Delete" [destructive]="true" (confirmed)="remove(t)" (cancelled)="confirmDelete.set(false)">
      {{ t.feeForId ? 'This is a transfer fee.' : 'You can undo right after.' }} {{ hasFee() ? 'Its transfer fee is deleted too.' : '' }}
    </wl-dialog>
  } @else {
    <wl-empty icon="search" title="Not on this device" body="This entry is older than what this device keeps, or it was deleted.">
      <a class="wl-btn" routerLink="/activity">Back to activity</a>
    </wl-empty>
  }`,
})
export class EntryPage {
  readonly store = inject(Store);
  private readonly api = inject(Api);
  private readonly toasts = inject(Toasts);
  private readonly router = inject(Router);
  private readonly nav = inject(Nav);
  readonly id = input.required<string>();
  readonly today = todayLocal();
  readonly whyOptions = WHY_OPTIONS.map((w) => ({ value: w, label: w.charAt(0).toUpperCase() + w.slice(1) }));

  readonly row = computed(() => this.store.txnById().get(this.id()) ?? null);
  readonly op = computed(() => {
    this.store.outbox();
    return this.store.opFor(this.id()) ?? null;
  });
  readonly hasFee = computed(() => this.store.transactions().some((t) => t.feeForId === this.id()));
  readonly title = computed(() => {
    const t = this.row();
    if (!t) return 'Entry';
    if (t.type === 'transfer') return 'Transfer';
    const item = t.itemId ? this.store.itemById().get(t.itemId)?.name : null;
    return item ?? this.store.categoryById().get(t.categoryId ?? '')?.name ?? 'Entry';
  });
  readonly typeLabel = computed(() => ({ expense: 'Expense', income: 'Income', transfer: 'Transfer' })[this.row()?.type ?? 'expense']);
  readonly when = computed(() => {
    const t = this.row();
    return t ? `${formatRelativeDay(t.localDate, this.today)} · ${formatTime(t.occurredAt)}` : '';
  });
  readonly details = computed(() => {
    const t = this.row();
    if (!t) return [];
    const a = this.store.accountById();
    const out: { label: string; value: string }[] = [];
    if (t.type === 'transfer') {
      out.push({ label: 'From', value: a.get(t.accountId)?.name ?? 'Account' }, { label: 'To', value: a.get(t.toAccountId ?? '')?.name ?? 'Account' });
      const fee = this.store.transactions().find((x) => x.feeForId === t.id);
      if (fee) out.push({ label: 'Fee', value: formatTaka(fee.amount) });
    } else {
      out.push({ label: 'Category', value: this.store.categoryPath(t.categoryId) });
      if (t.itemId) out.push({ label: 'Item', value: this.store.itemById().get(t.itemId)?.name ?? 'Item' });
      const d = describeValues(this.store.schemaFor(t.categoryId, t.fieldVersion), t.fields, (p) => formatTaka(p));
      if (d) out.push({ label: 'Details', value: d });
      out.push({ label: 'Account', value: a.get(t.accountId)?.name ?? 'Account' });
    }
    if (t.why) out.push({ label: 'Why', value: t.why.charAt(0).toUpperCase() + t.why.slice(1) });
    if (t.forWhom) out.push({ label: 'For whom', value: t.forWhom });
    if (t.occasion) out.push({ label: 'Occasion', value: t.occasion });
    if (t.note) out.push({ label: 'Note', value: t.note });
    if (t.tags.length) out.push({ label: 'Tags', value: t.tags.join(', ') });
    if (t.splitGroupId) out.push({ label: 'Split', value: `Part of a split payment (${this.store.transactions().filter((x) => x.splitGroupId === t.splitGroupId).length} parts)` });
    out.push({ label: 'Added by', value: `${this.store.memberName(t.createdBy)} · ${formatDay(toLocalDate(t.createdAt))} ${formatTime(t.createdAt)}` });
    return out;
  });

  readonly history = signal<ChangeLogEntry[] | null>(null);
  readonly historyError = signal<string | null>(null);
  readonly confirmDelete = signal(false);

  // Edit form
  readonly editing = signal(false);
  readonly editError = signal<string | null>(null);
  readonly amountText = signal('');
  readonly date = signal('');
  readonly accountId = signal('');
  readonly toAccountId = signal('');
  readonly categoryId = signal<string | null>(null);
  readonly itemId = signal<string | null>(null);
  readonly fieldInputs = signal<Record<string, string>>({});
  readonly why = signal<Why | null>(null);
  readonly forWhom = signal('');
  readonly occasion = signal('');
  readonly note = signal('');
  readonly tags = signal('');
  readonly schema = computed(() => {
    const t = this.row();
    // Same category: keep the entry's field version; a new category uses its current one.
    return this.store.schemaFor(this.categoryId(), t && t.categoryId === this.categoryId() ? t.fieldVersion : undefined);
  });
  readonly categoryOptions = computed(() => {
    const kind = this.row()?.type === 'income' ? 'income' : 'expense';
    return this.store.categories().filter((c) => c.kind === kind && !this.store.categories().some((k) => k.parentId === c.id)).map((c) => ({ value: c.id, label: this.store.categoryPath(c.id) }));
  });
  readonly itemOptions = computed(() => this.store.items().filter((i) => i.categoryId === this.categoryId()).map((i) => ({ value: i.id, label: i.name })));

  constructor() {
    effect(() => {
      const id = this.id();
      // Reload when the row changes (someone edited it).
      void this.row()?.rev;
      void this.loadHistory(id);
    });
  }

  private async loadHistory(id: string): Promise<void> {
    try {
      this.history.set(await this.api.get<ChangeLogEntry[]>(`/history/${id}`));
      this.historyError.set(null);
    } catch {
      this.historyError.set('History shows when you are online.');
    }
  }

  at(iso: string): string {
    return `${formatRelativeDay(toLocalDate(iso), this.today)} ${formatTime(iso)}`;
  }

  describe(h: ChangeLogEntry): string {
    if (h.action === 'create') return 'Added this entry';
    if (h.action === 'delete') return 'Deleted it';
    if (h.action === 'restore') return 'Restored it';
    if (h.action === 'update') return `Changed ${(FIELD_LABELS[h.field ?? ''] ?? h.field ?? 'it').toLowerCase()}`;
    return String(h.action);
  }

  value(field: string, v: unknown): string {
    if (v === null || v === undefined || v === '') return 'none';
    if (field === 'amount' && typeof v === 'number') return formatTaka(v);
    if (field === 'accountId' || field === 'toAccountId') return this.store.accountById().get(String(v))?.name ?? 'an account';
    if (field === 'categoryId') return this.store.categoryPath(String(v));
    if (field === 'itemId') return this.store.itemById().get(String(v))?.name ?? 'an item';
    if (field === 'localDate' && typeof v === 'string') return formatDay(v);
    if (field === 'fields' && typeof v === 'object') {
      const t = this.row();
      return describeValues(this.store.schemaFor(t?.categoryId, t?.fieldVersion), v as FieldValues, (p) => formatTaka(p)) || 'none';
    }
    if (Array.isArray(v)) return v.join(', ') || 'none';
    return String(v);
  }

  choices(opts: string[] | undefined) {
    return (opts ?? []).map((o) => ({ value: o, label: o }));
  }

  setField(key: string, v: string): void {
    this.fieldInputs.update((m) => ({ ...m, [key]: v }));
  }

  setWhy(v: string | null): void {
    this.why.set(v as Why | null);
  }

  setCategory(id: string | null): void {
    if (!id || id === this.categoryId()) return;
    this.categoryId.set(id);
    this.itemId.set(null);
    this.fieldInputs.set({});
  }

  startEdit(): void {
    const t = this.row();
    if (!t) return;
    this.amountText.set(poishaToInput(t.amount));
    this.date.set(t.localDate);
    this.accountId.set(t.accountId);
    this.toAccountId.set(t.toAccountId ?? '');
    this.categoryId.set(t.categoryId);
    this.itemId.set(t.itemId);
    const schema = this.store.schemaFor(t.categoryId, t.fieldVersion);
    const inputs: Record<string, string> = {};
    for (const f of schema.fields) {
      const v = t.fields[f.key];
      if (v === null || v === undefined) continue;
      inputs[f.key] = f.type === 'money' && typeof v === 'number' ? poishaToInput(v) : String(v);
    }
    this.fieldInputs.set(inputs);
    this.why.set(t.why);
    this.forWhom.set(t.forWhom ?? '');
    this.occasion.set(t.occasion ?? '');
    this.note.set(t.note ?? '');
    this.tags.set(t.tags.join(', '));
    this.editError.set(null);
    this.editing.set(true);
  }

  async saveEdit(): Promise<void> {
    const t = this.row();
    if (!t) return;
    const amount = parseTaka(this.amountText());
    if (amount === null || amount <= 0) return void this.editError.set('Enter an amount');
    const schema = this.schema();
    const fields: FieldValues = {};
    for (const f of schema.fields) {
      const raw = this.fieldInputs()[f.key];
      if (raw === undefined || !raw.trim()) continue;
      fields[f.key] = (f.type === 'number' ? raw.trim() : parseFieldInput(f, raw)) ?? raw.trim();
    }
    if (t.type !== 'transfer' && validateFieldValues(schema, fields).length) return void this.editError.set('Check the details: ' + validateFieldValues(schema, fields)[0].message);
    if (t.type === 'transfer' && this.toAccountId() === this.accountId()) return void this.editError.set('From and to must be different accounts');
    const patch: Record<string, unknown> = {};
    const set = (k: string, v: unknown, cur: unknown) => {
      if (JSON.stringify(v) !== JSON.stringify(cur)) patch[k] = v;
    };
    set('amount', amount, t.amount);
    set('localDate', this.date(), t.localDate);
    set('accountId', this.accountId(), t.accountId);
    set('note', this.note().trim() || null, t.note);
    set('tags', this.tags().split(',').map((x) => x.trim()).filter(Boolean), t.tags);
    if (t.type === 'transfer') set('toAccountId', this.toAccountId(), t.toAccountId);
    else {
      set('categoryId', this.categoryId(), t.categoryId);
      set('itemId', this.itemId(), t.itemId);
      set('fields', fields, t.fields);
      if (this.categoryId() !== t.categoryId) patch['fieldVersion'] = this.store.categoryById().get(this.categoryId() ?? '')?.fieldVersion ?? 0;
      set('why', this.why(), t.why);
      set('forWhom', this.forWhom().trim() || null, t.forWhom);
      set('occasion', this.occasion().trim() || null, t.occasion);
    }
    if (Object.keys(patch).length) await this.store.updateTxn(t.id, patch);
    this.editing.set(false);
    this.toasts.show(Object.keys(patch).length ? 'Saved' : 'No changes');
  }

  split(): void {
    const t = this.row();
    if (!t) return;
    if (t.splitGroupId) void this.router.navigate(['/split', t.splitGroupId]);
    else void this.router.navigate(['/split', uuid()], { queryParams: { from: t.id } });
  }

  async remove(t: Transaction): Promise<void> {
    this.confirmDelete.set(false);
    const fee = this.store.transactions().find((x) => x.feeForId === t.id) ?? null;
    try {
      await this.store.deleteTxns([t.id]);
      this.toasts.show('Deleted', {
        actionLabel: 'Undo',
        action: () => {
          void this.store.restoreTxn(t);
          if (fee) void this.store.restoreTxn(fee);
        },
      });
      this.nav.back('/activity');
    } catch (e) {
      this.toasts.error(errorText(e));
    }
  }
}
