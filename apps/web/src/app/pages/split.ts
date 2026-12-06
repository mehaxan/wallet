import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { computeTotal, formatTaka, parseTaka, poishaToInput, todayLocal, type TxnType } from '@wallet/shared';
import { errorText, uuid } from '../core/api';
import { Nav } from '../core/nav';
import { Store } from '../core/store';
import { Toasts } from '../core/ui-state';
import { WlAppBar, WlIcon, WlSelect } from '../ui/ui';

interface Part {
  key: string;
  id: string | null;
  categoryId: string | null;
  amountText: string;
  note: string;
}

/** One payment spread over several categories (FR-TXN-7). The account moves by the total once. */
@Component({
  selector: 'wl-split-page',
  imports: [WlAppBar, WlSelect, WlIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<wl-appbar title="Split payment" [back]="true" subtitle="One payment, several categories" />
  <div class="wl-page">
    <div class="wl-grid-2">
      <div class="wl-field">
        <label for="s-account">Paid from</label>
        <div class="wl-field-box">
          <select #sa id="s-account" class="wl-native" (change)="accountId.set(sa.value)">
            @for (a of store.moneyAccounts(); track a.id) {
              <option [value]="a.id" [selected]="a.id === account()">{{ a.name }}</option>
            }
            @if (store.loans().length) {
              <optgroup label="Loans and dues">
                @for (a of store.loans(); track a.id) {
                  <option [value]="a.id" [selected]="a.id === account()">{{ a.name }}</option>
                }
              </optgroup>
            }
          </select>
        </div>
      </div>
      <div class="wl-field">
        <label for="s-date">Date</label>
        <div class="wl-field-box"><input #sd id="s-date" type="date" [max]="today" [value]="date()" (change)="sd.value && date.set(sd.value)" /></div>
      </div>
    </div>

    @for (p of parts(); track p.key; let i = $index) {
      <section class="wl-card">
        <div class="wl-row-between"><span class="wl-card-label">Part {{ i + 1 }}</span>
          @if (parts().length > 1) {
            <button type="button" class="wl-iconbtn" [attr.aria-label]="'Remove part ' + (i + 1)" (click)="remove(i)"><wl-icon name="trash" [size]="18" /></button>
          }
        </div>
        <wl-select label="Category" [options]="categoryOptions()" [value]="p.categoryId" (valueChange)="update(i, { categoryId: $event })" [clearable]="false" />
        <div class="wl-grid-2">
          <div class="wl-field">
            <label [for]="'s-amt-' + i">Amount</label>
            <div class="wl-field-box"><span class="wl-field-prefix">৳</span><input #pa [id]="'s-amt-' + i" inputmode="decimal" [value]="p.amountText" (input)="update(i, { amountText: pa.value })" /></div>
          </div>
          <div class="wl-field">
            <label [for]="'s-note-' + i">Note</label>
            <div class="wl-field-box"><input #pn [id]="'s-note-' + i" [value]="p.note" (input)="update(i, { note: pn.value })" /></div>
          </div>
        </div>
      </section>
    }
    <button type="button" class="wl-btn" (click)="add()"><wl-icon name="plus" [size]="18" /> Add part</button>

    <div class="wl-cart-total"><span>Total paid</span><span>{{ total() }}</span></div>
    @if (error()) {
      <p class="wl-error-text" role="alert">{{ error() }}</p>
    }
    <button type="button" class="wl-btn wl-btn-primary wl-btn-block" (click)="save()">Save split</button>
  </div>`,
})
export class SplitPage {
  readonly store = inject(Store);
  private readonly toasts = inject(Toasts);
  private readonly nav = inject(Nav);
  readonly groupId = input.required<string>();
  /** The entry being split, for a new split. */
  readonly from = input<string | undefined>(undefined);
  readonly today = todayLocal();

  readonly accountId = signal<string | null>(null);
  readonly date = signal(this.today);
  readonly kind = signal<TxnType>('expense');
  readonly parts = signal<Part[]>([]);
  readonly error = signal<string | null>(null);
  private loaded = false;

  readonly account = computed(() => this.accountId() ?? this.store.moneyAccounts()[0]?.id ?? null);
  readonly categoryOptions = computed(() => {
    const kind = this.kind() === 'income' ? 'income' : 'expense';
    const cats = this.store.categories();
    return cats.filter((c) => c.kind === kind && !cats.some((k) => k.parentId === c.id)).map((c) => ({ value: c.id, label: this.store.categoryPath(c.id) }));
  });
  readonly total = computed(() => formatTaka(this.parts().reduce((s, p) => s + (parseTaka(p.amountText) ?? 0), 0)));

  constructor() {
    effect(() => {
      const group = this.groupId();
      const from = this.from();
      const txns = this.store.transactions();
      if (this.loaded || !this.store.loaded()) return;
      untracked(() => {
        const existing = txns.filter((t) => t.splitGroupId === group);
        const seed = existing.length ? existing : txns.filter((t) => t.id === from);
        this.loaded = true;
        if (!seed.length) return this.parts.set([this.blank(), this.blank()]);
        this.accountId.set(seed[0].accountId);
        this.date.set(seed[0].localDate);
        this.kind.set(seed[0].type === 'income' ? 'income' : 'expense');
        const parts = seed.map((t) => ({ key: uuid(), id: t.id, categoryId: t.categoryId, amountText: poishaToInput(t.amount), note: t.note ?? '' }));
        this.parts.set(existing.length ? parts : [...parts, this.blank()]);
      });
    });
  }

  private blank(): Part {
    return { key: uuid(), id: null, categoryId: null, amountText: '', note: '' };
  }

  update(i: number, patch: Partial<Part>): void {
    this.parts.update((ps) => ps.map((p, j) => (j === i ? { ...p, ...patch } : p)));
  }

  add(): void {
    this.parts.update((ps) => [...ps, this.blank()]);
  }

  remove(i: number): void {
    this.parts.update((ps) => ps.filter((_, j) => j !== i));
  }

  async save(): Promise<void> {
    const account = this.account();
    if (!account) return void this.error.set('Add an account first');
    const filled = this.parts().filter((p) => p.amountText.trim() || p.categoryId);
    if (!filled.length) return void this.error.set('Add at least one part');
    for (const [i, p] of filled.entries()) {
      const a = parseTaka(p.amountText);
      if (!p.categoryId) return void this.error.set(`Pick a category for part ${i + 1}`);
      if (a === null || a <= 0) return void this.error.set(`Enter an amount for part ${i + 1}`);
    }
    const group = this.groupId();
    const byId = this.store.txnById();
    // A first split keeps the original entry (same id and history) as its first part.
    const original = this.from() && !this.store.transactions().some((t) => t.splitGroupId === group) ? byId.get(this.from()!) : undefined;
    const keptOriginal = !!original && filled.some((p) => p.id === original.id);
    try {
      await this.store.replaceSplit(group, this.date(), filled.map((p) => {
        const cur = p.id ? byId.get(p.id) : undefined;
        const amount = parseTaka(p.amountText)!;
        // Fields stay only if they still add up to this part's amount (e.g. 1.5 kg × ৳ 80 needs ৳ 120).
        const total = cur ? computeTotal(this.store.schemaFor(cur.categoryId, cur.fieldVersion), cur.fields) : null;
        const keep = cur && cur.categoryId === p.categoryId && (total === null || total === amount);
        return {
          id: p.id ?? undefined, type: this.kind(), amount, accountId: account,
          categoryId: p.categoryId, itemId: keep ? cur.itemId : null, fields: keep ? cur.fields : {}, fieldVersion: keep ? cur.fieldVersion : (this.store.categoryById().get(p.categoryId ?? '')?.fieldVersion ?? 0),
          why: cur?.why ?? null, forWhom: cur?.forWhom ?? null, occasion: cur?.occasion ?? null, tags: cur?.tags ?? [], note: p.note.trim() || null,
        };
      }));
      // The original was removed from the parts: delete it too.
      if (original && !keptOriginal) await this.store.deleteTxns([original.id]);
      this.toasts.show(`Saved ${filled.length} parts`);
      this.nav.back('/activity');
    } catch (e) {
      this.error.set(errorText(e));
    }
  }
}
