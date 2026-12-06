import { Nav } from '../core/nav';
import { afterNextRender, ChangeDetectionStrategy, Component, computed, effect, ElementRef, inject, input, signal, untracked, viewChild } from '@angular/core';
import { Router } from '@angular/router';
import {
  addDays, computeTotal, formatTaka, parseFieldInput, parseTaka, poishaToInput, todayLocal, validateFieldValues, WHY_OPTIONS,
  type Category, type FieldDef, type FieldValues, type Item, type TxnType, type Why,
} from '@wallet/shared';
import { errorText, uuid } from '../core/api';
import { Store, type LineDraft } from '../core/store';
import { Toasts } from '../core/ui-state';
import { categoryIcon } from '../ui/txn-row';
import { TakaPipe, WlAppBar, WlChips, WlIcon, WlSeg, WlSelect, type SegOption } from '../ui/ui';

export const LAST_ACCOUNT_KEY = 'wl-last-account';

interface CartLine {
  draft: LineDraft;
  title: string;
  detail: string;
}

const TYPE_OPTIONS: SegOption[] = [
  { value: 'expense', label: 'Expense', tone: 'expense' },
  { value: 'income', label: 'Income', tone: 'income' },
  { value: 'transfer', label: 'Transfer', tone: 'transfer' },
];

const WHY_LABELS: Record<Why, string> = { need: 'Need', want: 'Want', emergency: 'Emergency', gift: 'Gift', planned: 'Planned' };

/** Add entry: a cart of one or more lines saved together, offline-first (FR-TXN-1, D32). */
@Component({
  selector: 'wl-add-page',
  imports: [WlAppBar, WlSeg, WlChips, WlSelect, WlIcon, TakaPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<wl-appbar title="Add entry" [back]="true" [subtitle]="cart().length ? cart().length + ' in cart' : null" />
  <div class="wl-page">
    <wl-seg label="Entry type" [options]="typeOptions" [value]="kind()" (valueChange)="setKind($event)" />

    @if (store.moneyAccounts().length === 0) {
      <p class="wl-caption">Add an account first in More › Accounts.</p>
    }

    <section class="wl-stack">
      <span class="wl-label">{{ kind() === 'transfer' ? 'From' : 'Account' }}</span>
      <div class="wl-accts" role="group" aria-label="Account">
        @for (a of pickable(); track a.id) {
          <button type="button" class="wl-acct" [class.is-on]="account() === a.id" [attr.aria-pressed]="account() === a.id" (click)="pickAccount(a.id)">
            <span class="wl-acct-top">{{ a.name }} @if (account() === a.id) {<wl-icon name="check" [size]="16" cls="wl-acct-check" />}</span>
            <span class="wl-amount">{{ store.balances().get(a.id) ?? 0 | taka }}</span>
          </button>
        }
      </div>
    </section>

    @if (kind() === 'transfer') {
      <section class="wl-stack">
        <span class="wl-label">To</span>
        <div class="wl-accts" role="group" aria-label="To account">
          @for (a of pickable(); track a.id) {
            @if (a.id !== account()) {
              <button type="button" class="wl-acct" [class.is-on]="target() === a.id" [attr.aria-pressed]="target() === a.id" (click)="toAccount.set(a.id)">
                <span class="wl-acct-top">{{ a.name }}</span>
                <span class="wl-amount">{{ store.balances().get(a.id) ?? 0 | taka }}</span>
              </button>
            }
          }
        </div>
      </section>
    } @else {
      <section class="wl-stack">
        <span class="wl-label">Category</span>
        <div class="wl-catgrid" role="group" aria-label="Category group">
          @for (g of groups(); track g.id) {
            <button type="button" class="wl-cat" [class]="'wl-cat ' + kind()" [class.is-on]="group() === g.id" [attr.aria-pressed]="group() === g.id" (click)="pickGroup(g)">
              <span class="wl-cat-disc"><wl-icon [name]="icon(g.id)" [size]="22" /></span>{{ g.name }}
            </button>
          }
        </div>
        @if (children().length) {
          <wl-chips label="In {{ groupName() }}" [options]="childOptions()" [value]="categoryId()" (valueChange)="pickCategory($event)" />
        }
      </section>

      @if (categoryId()) {
        <wl-select label="Item" [options]="itemOptions()" [value]="itemId()" (valueChange)="itemId.set($event)" [creatable]="true" placeholder="Optional" (created)="createItem($event)" />
        @for (f of fields(); track f.key) {
          @switch (f.type) {
            @case ('choice') {
              <wl-chips [label]="f.label" [options]="choiceOptions(f)" [value]="fieldText(f.key) || null" (valueChange)="setField(f.key, $event ?? '')" />
            }
            @case ('count') {
              <div class="wl-stepper">
                <span class="wl-field-help" [id]="'lbl-' + f.key">{{ f.label }}</span>
                <div class="wl-stepper-box" role="group" [attr.aria-labelledby]="'lbl-' + f.key">
                  <button type="button" class="wl-stepper-btn" aria-label="Less" [disabled]="countOf(f.key) <= 0" (click)="step(f.key, -1)">−</button>
                  <span class="wl-stepper-val" aria-live="polite">{{ fieldText(f.key) || '–' }}</span>
                  <button type="button" class="wl-stepper-btn" aria-label="More" (click)="step(f.key, 1)">+</button>
                </div>
              </div>
            }
            @default {
              <div class="wl-field" [class.wl-field-error]="fieldError(f.key)">
                <label [for]="'f-' + f.key">{{ f.label }}{{ f.unit ? ' (' + f.unit + ')' : '' }}</label>
                <div class="wl-field-box">
                  @if (f.type === 'money') {
                    <span class="wl-field-prefix">৳</span>
                  }
                  <input #fi [id]="'f-' + f.key" [type]="f.type === 'date' ? 'date' : 'text'" [attr.inputmode]="f.type === 'money' || f.type === 'number' ? 'decimal' : null"
                    [value]="fieldText(f.key)" (input)="setField(f.key, fi.value)" autocomplete="off" />
                </div>
                @if (fieldError(f.key); as e) {
                  <span class="wl-field-help">{{ e }}</span>
                }
              </div>
            }
          }
        }
      }
    }

    <div class="wl-field wl-field-amount" [class.wl-field-error]="amountError()">
      <label for="amount">{{ computedTotal() !== null ? 'Total (worked out)' : 'Amount' }}</label>
      <div class="wl-field-box">
        <span class="wl-field-prefix">৳</span>
        @if (computedTotal() !== null) {
          <input id="amount" [value]="amountShown()" readonly />
        } @else {
          <input #amountInput id="amount" inputmode="decimal" autocomplete="off" placeholder="0" [value]="amountText()" (input)="amountText.set(amountInput.value)" (keydown.enter)="save()" />
        }
      </div>
      @if (amountError(); as e) {
        <span class="wl-field-help">{{ e }}</span>
      }
    </div>

    @if (kind() === 'transfer') {
      <div class="wl-field">
        <label for="fee">Fee (optional)</label>
        <div class="wl-field-box"><span class="wl-field-prefix">৳</span><input #feeInput id="fee" inputmode="decimal" autocomplete="off" placeholder="0" [value]="feeText()" (input)="feeText.set(feeInput.value)" /></div>
        <span class="wl-field-help">Recorded as an expense in Fees.</span>
      </div>
    }

    <section class="wl-stack">
      <span class="wl-label">Date</span>
      <div class="wl-quick">
        <button type="button" class="wl-btn" [class.is-on]="date() === today" (click)="date.set(today)">Today</button>
        <button type="button" class="wl-btn" [class.is-on]="date() === yesterday" (click)="date.set(yesterday)">Yesterday</button>
        <div class="wl-field wl-grow">
          <label for="date" class="wl-caption" hidden>Date</label>
          <div class="wl-field-box"><input #dateInput id="date" type="date" aria-label="Date" [max]="today" [value]="date()" (change)="dateInput.value && date.set(dateInput.value)" /></div>
        </div>
      </div>
    </section>

    <button type="button" class="wl-btn wl-btn-ghost wl-more-toggle" [attr.aria-expanded]="more()" (click)="more.set(!more())">{{ more() ? 'Fewer details' : 'More details' }}</button>
    @if (more()) {
      <div class="wl-stack">
        @if (kind() !== 'transfer') {
          <wl-chips label="Why" [options]="whyOptions" [value]="why()" (valueChange)="setWhy($event)" />
          <div class="wl-grid-2">
            <div class="wl-field"><label for="forWhom">For whom</label><div class="wl-field-box"><input #fw id="forWhom" [value]="forWhom()" (input)="forWhom.set(fw.value)" /></div></div>
            <div class="wl-field"><label for="occasion">Occasion</label><div class="wl-field-box"><input #oc id="occasion" [value]="occasion()" (input)="occasion.set(oc.value)" /></div></div>
          </div>
        }
        <div class="wl-field"><label for="note">Note</label><div class="wl-field-box"><input #nt id="note" [value]="note()" (input)="note.set(nt.value)" /></div></div>
        <div class="wl-field"><label for="tags">Tags</label><div class="wl-field-box"><input #tg id="tags" placeholder="eid, trip" [value]="tags()" (input)="tags.set(tg.value)" /></div><span class="wl-field-help">Separate with commas.</span></div>
      </div>
    }

    @if (cart().length) {
      <section class="wl-stack">
        <span class="wl-label">Cart</span>
        <div>
          @for (c of cart(); track c.draft.id; let i = $index) {
            <div class="wl-cart-line">
              <div class="wl-item-main"><span class="wl-item-name">{{ c.title }}</span><span class="wl-item-detail">{{ c.detail }}</span></div>
              <span class="wl-item-total">{{ c.draft.amount | taka: (c.draft.type === 'income' ? 'income' : c.draft.type === 'expense' ? 'expense' : 'transfer') }}</span>
              <button type="button" class="wl-iconbtn wl-item-remove" [attr.aria-label]="'Remove ' + c.title" (click)="removeLine(i)"><wl-icon name="close" [size]="18" /></button>
            </div>
          }
        </div>
        <div class="wl-cart-total"><span>Total</span><span>{{ cartTotal() | taka }}</span></div>
      </section>
    }

    @if (error()) {
      <p class="wl-error-text" role="alert">{{ error() }}</p>
    }

    <div class="wl-grid-2">
      <button type="button" class="wl-btn" (click)="addToCart()">Add to cart</button>
      <button type="button" class="wl-btn wl-btn-primary" [disabled]="saving()" (click)="save()">Save{{ saveCount() > 1 ? ' ' + saveCount() : '' }}</button>
    </div>
  </div>`,
})
export class AddPage {
  readonly store = inject(Store);
  private readonly toasts = inject(Toasts);
  private readonly router = inject(Router);
  private readonly nav = inject(Nav);

  /** Query params (?type=expense, ?template=id). */
  readonly type = input<string | undefined>(undefined);
  readonly template = input<string | undefined>(undefined);
  /** With ?template: the scheduled date this fills in; marked handled after saving. */
  readonly due = input<string | undefined>(undefined);
  /** Prefill from the Loans screen: ?from=, ?to= (account ids), ?amt= (poisha), ?memo= (the note). */
  readonly from = input<string | undefined>(undefined);
  readonly to = input<string | undefined>(undefined);
  readonly amt = input<string | undefined>(undefined);
  readonly memo = input<string | undefined>(undefined);

  readonly typeOptions = TYPE_OPTIONS;
  readonly whyOptions = WHY_OPTIONS.map((w) => ({ value: w, label: WHY_LABELS[w] }));
  readonly today = todayLocal();
  readonly yesterday = addDays(this.today, -1);

  readonly kind = signal<TxnType>('expense');
  readonly accountId = signal<string | null>(localStorage.getItem(LAST_ACCOUNT_KEY));
  readonly toAccount = signal<string | null>(null);
  readonly group = signal<string | null>(null);
  readonly categoryId = signal<string | null>(null);
  readonly itemId = signal<string | null>(null);
  readonly fieldInputs = signal<Record<string, string>>({});
  readonly amountText = signal('');
  readonly feeText = signal('');
  readonly date = signal(this.today);
  readonly more = signal(false);
  readonly why = signal<Why | null>(null);
  readonly forWhom = signal('');
  readonly occasion = signal('');
  readonly note = signal('');
  readonly tags = signal('');
  readonly cart = signal<CartLine[]>([]);
  readonly error = signal<string | null>(null);
  readonly touched = signal(false);
  readonly saving = signal(false);
  private readonly amountInput = viewChild<ElementRef<HTMLInputElement>>('amountInput');

  /** The selected account, falling back to the last used one, then the first. */
  readonly account = computed(() => {
    const ids = new Set(this.store.accounts().map((a) => a.id));
    const a = this.accountId();
    return a && ids.has(a) ? a : (this.store.moneyAccounts()[0]?.id ?? null);
  });

  /**
   * Where a transfer goes. Money coming back from a loan lands in the last-used
   * money account unless another is picked.
   */
  readonly target = computed(() => {
    const picked = this.toAccount();
    if (picked) return picked;
    const from = this.store.accountById().get(this.account() ?? '');
    if (from?.type !== 'loan') return null;
    const last = localStorage.getItem(LAST_ACCOUNT_KEY);
    return this.store.moneyAccounts().find((a) => a.id === last)?.id ?? this.store.moneyAccounts()[0]?.id ?? null;
  });

  /** Money accounts, plus a loan when one is chosen (opened from the Loans screen). */
  readonly pickable = computed(() => {
    const chosen = new Set([this.account(), this.target()]);
    return this.store.accounts().filter((a) => a.type !== 'loan' || chosen.has(a.id));
  });

  readonly groups = computed(() => this.store.categories().filter((c) => !c.parentId && c.kind === this.kindForCats()));
  readonly children = computed(() => (this.group() ? this.store.categories().filter((c) => c.parentId === this.group()) : []));
  readonly childOptions = computed(() => this.children().map((c) => ({ value: c.id, label: c.name })));
  readonly groupName = computed(() => this.store.categoryById().get(this.group() ?? '')?.name ?? '');
  readonly category = computed(() => this.store.categoryById().get(this.categoryId() ?? '') ?? null);
  readonly schema = computed(() => this.store.schemaFor(this.categoryId()));
  readonly fields = computed(() => this.schema().fields);
  readonly items = computed(() => this.store.items().filter((i) => i.categoryId === this.categoryId()));
  readonly itemOptions = computed(() => this.items().map((i) => ({ value: i.id, label: i.name, meta: i.unit ?? undefined })));

  readonly values = computed<FieldValues>(() => {
    const out: FieldValues = {};
    for (const f of this.fields()) {
      const raw = this.fieldInputs()[f.key];
      if (raw === undefined || raw.trim() === '') continue;
      const v = f.type === 'number' ? raw.trim() : parseFieldInput(f, raw);
      // Unparseable input stays as text so validation can flag it.
      out[f.key] = v ?? raw.trim();
    }
    return out;
  });
  readonly fieldErrors = computed(() => new Map(validateFieldValues(this.schema(), this.values()).map((e) => [e.key, e.message])));
  readonly computedTotal = computed(() => (this.kind() === 'transfer' || this.schema().totalRule.kind === 'amount' ? null : computeTotal(this.schema(), this.values())));
  readonly amount = computed(() => this.computedTotal() ?? parseTaka(this.amountText()));
  readonly amountShown = computed(() => poishaToInput(this.computedTotal() ?? 0));
  readonly amountError = computed(() => {
    if (!this.touched()) return null;
    const a = this.amount();
    if (a === null || a <= 0) return this.computedTotal() === null && this.schema().totalRule.kind !== 'amount' ? 'Fill in the fields above, or enter an amount' : 'Enter an amount';
    return null;
  });
  readonly cartTotal = computed(() => this.cart().reduce((s, c) => s + (c.draft.type === 'income' ? c.draft.amount : c.draft.type === 'expense' ? -c.draft.amount : 0), 0));
  readonly saveCount = computed(() => this.cart().length + (this.hasCurrent() ? 1 : 0));

  constructor() {
    // Apply ?type= and ?template= once the inputs are bound.
    effect(() => {
      const t = this.type();
      if (t === 'expense' || t === 'income' || t === 'transfer') untracked(() => this.setKind(t));
    });
    effect(() => {
      const from = this.from();
      const to = this.to();
      const amount = Number(this.amt());
      const note = this.memo();
      untracked(() => {
        if (from) this.accountId.set(from);
        if (to) this.toAccount.set(to);
        if (Number.isSafeInteger(amount) && amount > 0) this.amountText.set(poishaToInput(amount));
        if (note) {
          this.note.set(note);
          this.more.set(true);
        }
      });
    });
    effect(() => {
      const id = this.template();
      const tpl = id ? this.store.templates().find((x) => x.id === id) : null;
      // Once only: a later sync must not reset what was typed.
      if (tpl && !this.templateLoaded) {
        this.templateLoaded = true;
        untracked(() => this.loadTemplate(tpl.id));
      }
    });
    afterNextRender(() => this.amountInput()?.nativeElement.focus());
  }

  private kindForCats(): 'expense' | 'income' {
    return this.kind() === 'income' ? 'income' : 'expense';
  }

  icon(id: string): string {
    return categoryIcon(this.store, id);
  }

  setKind(v: string): void {
    const k = v as TxnType;
    if (k === this.kind()) return;
    this.kind.set(k);
    this.group.set(null);
    this.categoryId.set(null);
    this.itemId.set(null);
    this.fieldInputs.set({});
    this.error.set(null);
  }

  setWhy(v: string | null): void {
    this.why.set(v as Why | null);
  }

  pickAccount(id: string): void {
    this.accountId.set(id);
    if (this.toAccount() === id) this.toAccount.set(null);
  }

  pickGroup(g: Category): void {
    this.group.set(g.id);
    const kids = this.store.categories().filter((c) => c.parentId === g.id);
    // A group without children is itself the category.
    this.pickCategory(kids.length ? (kids.length === 1 ? kids[0].id : null) : g.id);
  }

  pickCategory(id: string | null): void {
    if (id === this.categoryId()) return;
    this.categoryId.set(id);
    this.itemId.set(null);
    // Start with each field's default.
    const defaults: Record<string, string> = {};
    for (const f of this.store.schemaFor(id).fields) {
      if (f.default === null || f.default === undefined || f.default === '') continue;
      defaults[f.key] = f.type === 'money' && typeof f.default === 'number' ? poishaToInput(f.default) : String(f.default);
    }
    this.fieldInputs.set(defaults);
  }

  choiceOptions(f: FieldDef) {
    return (f.options ?? []).map((o) => ({ value: o, label: o }));
  }

  fieldText(key: string): string {
    return this.fieldInputs()[key] ?? '';
  }

  fieldError(key: string): string | null {
    return this.touched() ? (this.fieldErrors().get(key) ?? null) : null;
  }

  setField(key: string, v: string): void {
    this.fieldInputs.update((m) => ({ ...m, [key]: v }));
  }

  countOf(key: string): number {
    const n = Number(this.fieldText(key));
    return Number.isFinite(n) ? n : 0;
  }

  step(key: string, by: number): void {
    this.setField(key, String(Math.max(0, this.countOf(key) + by)));
  }

  async createItem(name: string): Promise<void> {
    const categoryId = this.categoryId();
    if (!categoryId) return;
    try {
      const item = await this.store.mutate((api) => api.post<Item>('/items', { id: uuid(), categoryId, name }));
      this.itemId.set(item.id);
    } catch (e) {
      this.toasts.error(errorText(e));
    }
  }

  /** Something was typed or picked for the current line. */
  private hasCurrent(): boolean {
    return !!(this.amountText().trim() || this.computedTotal() !== null || Object.keys(this.values()).length);
  }

  /** Build the current line, or explain why it can't be saved. */
  private currentLine(): { line?: CartLine; error?: string } {
    const account = this.account();
    if (!account) return { error: 'Add an account first' };
    const amount = this.amount();
    if (amount === null || amount <= 0) return { error: this.amountError() ?? 'Enter an amount' };
    const tags = this.tags().split(',').map((t) => t.trim()).filter(Boolean).slice(0, 10);
    const base = { id: uuid(), amount, accountId: account, note: this.note().trim() || null, tags };
    if (this.kind() === 'transfer') {
      const to = this.target();
      if (!to || to === account) return { error: 'Pick the account the money goes to' };
      const fee = parseTaka(this.feeText());
      if (this.feeText().trim() && (fee === null || fee < 0)) return { error: 'The fee is not a valid amount' };
      const draft: LineDraft = { ...base, type: 'transfer', toAccountId: to, fee: fee ? { id: uuid(), amount: fee } : null };
      const names = this.store.accountById();
      return { line: { draft, title: `${names.get(account)?.name} → ${names.get(to)?.name}`, detail: fee ? `Fee ${formatTaka(fee)}` : 'Transfer' } };
    }
    const categoryId = this.categoryId();
    if (!categoryId) return { error: 'Pick a category' };
    if (this.fieldErrors().size) return { error: 'Check the highlighted fields' };
    const cat = this.category();
    const draft: LineDraft = {
      ...base, type: this.kind(), categoryId, itemId: this.itemId(), fields: this.values(), fieldVersion: cat?.fieldVersion ?? 0,
      why: this.why(), forWhom: this.forWhom().trim() || null, occasion: this.occasion().trim() || null, templateId: this.openTemplateId,
    };
    const item = this.itemId() ? this.store.itemById().get(this.itemId()!)?.name : null;
    return { line: { draft, title: item ?? this.store.categoryPath(categoryId), detail: [item ? this.store.categoryPath(categoryId) : null, this.store.accountById().get(account)?.name].filter(Boolean).join(' · ') } };
  }

  addToCart(): void {
    this.touched.set(true);
    const r = this.currentLine();
    if (!r.line) return void this.error.set(r.error ?? null);
    this.cart.update((c) => [...c, r.line!]);
    this.resetLine();
  }

  /** Keep account, date and type; clear what is specific to the line. */
  private resetLine(): void {
    this.amountText.set('');
    this.feeText.set('');
    this.itemId.set(null);
    this.pickCategory(null);
    this.categoryId.set(null);
    this.group.set(null);
    this.why.set(null);
    this.forWhom.set('');
    this.occasion.set('');
    this.note.set('');
    this.tags.set('');
    this.openTemplateId = null;
    this.error.set(null);
    this.touched.set(false);
    setTimeout(() => this.amountInput()?.nativeElement.focus());
  }

  removeLine(i: number): void {
    this.cart.update((c) => c.filter((_, j) => j !== i));
  }

  async save(): Promise<void> {
    if (this.saving()) return;
    const lines = this.cart().map((c) => c.draft);
    if (this.hasCurrent() || !lines.length) {
      this.touched.set(true);
      const r = this.currentLine();
      if (!r.line) return void this.error.set(r.error ?? null);
      lines.push(r.line.draft);
    }
    this.saving.set(true);
    try {
      const account = this.account();
      // A loan is chosen on purpose each time; it never becomes the default account.
      if (account && this.store.accountById().get(account)?.type !== 'loan') localStorage.setItem(LAST_ACCOUNT_KEY, account);
      const { ids } = await this.store.saveCart(lines, this.date());
      const tpl = this.template();
      const due = this.due();
      if (tpl && due && this.store.templates().find((t) => t.id === tpl)?.schedule) {
        void this.store.mutate((api) => api.post(`/templates/${tpl}/handled`, { through: due, skipped: false })).catch(() => undefined);
      }
      const n = lines.length;
      this.toasts.show(n === 1 ? 'Saved' : `Saved ${n} entries`, { actionLabel: 'Undo', action: () => void this.store.deleteTxns(ids) });
      this.nav.back('/');
    } catch (e) {
      this.error.set(errorText(e));
    } finally {
      this.saving.set(false);
    }
  }

  /** Prefill from a template: complete entries go to the cart, the first incomplete one is the form. */
  private loadTemplate(id: string): void {
    const tpl = this.store.templates().find((t) => t.id === id);
    if (!tpl) return;
    const account = this.account();
    const lines: CartLine[] = [];
    let open = false;
    for (const e of tpl.entries) {
      const acct = e.accountId ?? account;
      if (e.amount > 0 && acct && (e.type === 'transfer' ? e.toAccountId : e.categoryId)) {
        const draft: LineDraft = { id: uuid(), type: e.type, amount: e.amount, accountId: acct, toAccountId: e.toAccountId, categoryId: e.categoryId, itemId: e.itemId, fields: e.fields, fieldVersion: this.store.categoryById().get(e.categoryId ?? '')?.fieldVersion ?? 0, note: e.note, templateId: tpl.id };
        lines.push({ draft, title: e.type === 'transfer' ? 'Transfer' : this.store.categoryPath(e.categoryId), detail: this.store.accountById().get(acct)?.name ?? '' });
      } else if (!open) {
        open = true;
        this.setKind(e.type);
        if (e.accountId) this.accountId.set(e.accountId);
        if (e.type === 'transfer') this.toAccount.set(e.toAccountId);
        else if (e.categoryId) {
          const c = this.store.categoryById().get(e.categoryId);
          this.group.set(c?.parentId ?? c?.id ?? null);
          this.pickCategory(e.categoryId);
          this.itemId.set(e.itemId);
        }
        this.note.set(e.note ?? '');
        if (e.amount > 0) this.amountText.set(poishaToInput(e.amount));
        this.openTemplateId = tpl.id;
      }
    }
    this.cart.set(lines);
    const due = this.due();
    if (due && due <= this.today) this.date.set(due);
  }

  /** The template the form line came from, so it is linked like the rest. */
  private openTemplateId: string | null = null;
  private templateLoaded = false;
}
