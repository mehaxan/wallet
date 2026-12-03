import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { FIELD_TYPES, validateSchema, type FieldDef, type FieldType, type Item, type TotalRule, type TotalRuleKind } from '@wallet/shared';
import { errorText, uuid } from '../../core/api';
import { Session } from '../../core/session';
import { Store } from '../../core/store';
import { Toasts } from '../../core/ui-state';
import { WlAppBar, WlBanner, WlEmpty, WlIcon, WlSheet, WlSwitch } from '../../ui/ui';

const TYPE_LABELS: Record<FieldType, string> = {
  text: 'Text', number: 'Number (e.g. 1.5)', money: 'Money', place: 'Place', person: 'Person', count: 'Count (whole number)', date: 'Date', choice: 'Choice',
};
const RULE_LABELS: Record<TotalRuleKind, string> = { amount: 'Type the amount', quantity_x_unit_price: 'Quantity × unit price', fare_x_people: 'Fare × people' };

interface FieldDraft {
  uid: string;
  key: string | null;
  label: string;
  type: FieldType;
  required: boolean;
  options: string;
  unit: string;
}

/** Items of a category and its fields (FR-ITM-8/9, D22). Field changes make a new version. */
@Component({
  selector: 'wl-category-edit-page',
  imports: [WlAppBar, WlSheet, WlSwitch, WlBanner, WlEmpty, WlIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<wl-appbar [title]="category()?.name ?? 'Category'" [subtitle]="store.categoryPath(id())" [back]="true" />
  @if (category(); as c) {
    <div class="wl-page">
      <section class="wl-menu-group">
        <div class="wl-section-head">
          <span class="wl-section-title">Items</span>
          <button type="button" class="wl-btn wl-btn-ghost" (click)="newItem()"><wl-icon name="plus" [size]="18" /> Add</button>
        </div>
        <div class="wl-menu-list">
          @for (i of items(); track i.id) {
            <button type="button" class="wl-menu" (click)="editItem(i)">
              <span class="wl-menu-main"><span class="wl-menu-title">{{ i.name }}</span>@if (i.unit) {<span class="wl-menu-sub">Unit: {{ i.unit }}</span>}</span>
              @if (i.archived) {<span class="wl-chip">Archived</span>}
              <wl-icon name="edit" cls="wl-menu-chev" />
            </button>
          } @empty {
            <div class="wl-list-empty">No items. Items are the things you buy often, like Rice or Rickshaw.</div>
          }
        </div>
      </section>

      <section class="wl-stack">
        <div class="wl-section-head"><span class="wl-section-title">Fields · version {{ c.fieldVersion }}</span></div>
        @if (!owner()) {
          <wl-banner tone="info" icon="lock">Only the Owner can change fields.</wl-banner>
        } @else {
          <p class="wl-caption">Extra details asked for each entry. Older entries keep the fields they were saved with.</p>
        }
        @for (f of drafts(); track f.uid; let i = $index; let first = $first; let last = $last) {
          <section class="wl-card">
            <div class="wl-row-between">
              <span class="wl-card-label">{{ f.label || 'New field' }}{{ f.key ? '' : ' · new' }}</span>
              @if (owner()) {
                <span class="wl-row" style="gap: 0">
                  <button type="button" class="wl-iconbtn" aria-label="Move up" [disabled]="first" (click)="moveField(i, -1)"><wl-icon name="arrowUp" [size]="18" /></button>
                  <button type="button" class="wl-iconbtn" aria-label="Move down" [disabled]="last" (click)="moveField(i, 1)"><wl-icon name="arrowDown" [size]="18" /></button>
                  <button type="button" class="wl-iconbtn" [attr.aria-label]="'Remove ' + (f.label || 'field')" (click)="removeField(i)"><wl-icon name="trash" [size]="18" /></button>
                </span>
              }
            </div>
            <div class="wl-grid-2">
              <div class="wl-field">
                <label [for]="'fl-' + f.uid">Label</label>
                <div class="wl-field-box"><input #fl [id]="'fl-' + f.uid" maxlength="40" [disabled]="!owner()" [value]="f.label" (input)="updateField(i, { label: fl.value })" /></div>
              </div>
              <div class="wl-field">
                <label [for]="'ft-' + f.uid">Type</label>
                <div class="wl-field-box">
                  <select #ft [id]="'ft-' + f.uid" class="wl-native" [disabled]="!owner()" (change)="setFieldType(i, ft.value)">
                    @for (t of fieldTypes; track t) {
                      <option [value]="t" [selected]="t === f.type">{{ typeLabel(t) }}</option>
                    }
                  </select>
                </div>
              </div>
            </div>
            @if (f.type === 'choice') {
              <div class="wl-field">
                <label [for]="'fo-' + f.uid">Choices</label>
                <div class="wl-field-box"><input #fo [id]="'fo-' + f.uid" placeholder="kg, litre, piece" [disabled]="!owner()" [value]="f.options" (input)="updateField(i, { options: fo.value })" /></div>
                <span class="wl-field-help">Separate with commas.</span>
              </div>
            }
            @if (f.type === 'number') {
              <div class="wl-field">
                <label [for]="'fu-' + f.uid">Unit (optional)</label>
                <div class="wl-field-box"><input #fu [id]="'fu-' + f.uid" maxlength="10" placeholder="kg" [disabled]="!owner()" [value]="f.unit" (input)="updateField(i, { unit: fu.value })" /></div>
              </div>
            }
            <div class="wl-row-between">
              <span class="wl-caption">Required when it works out the total</span>
              <wl-switch [label]="'Required: ' + f.label" [disabled]="!owner()" [checked]="f.required" (checkedChange)="updateField(i, { required: $event })" />
            </div>
          </section>
        } @empty {
          <div class="wl-list-empty">No fields. Entries in {{ c.name }} ask for the amount only.</div>
        }
        @if (owner()) {
          <button type="button" class="wl-btn" [disabled]="drafts().length >= 12" (click)="addField()"><wl-icon name="plus" [size]="18" /> Add field</button>

          <div class="wl-field">
            <label for="rule">Total</label>
            <div class="wl-field-box">
              <select #rk id="rule" class="wl-native" (change)="setRule(rk.value)">
                @for (r of rules; track r) {
                  <option [value]="r" [selected]="r === ruleKind()">{{ ruleLabel(r) }}</option>
                }
              </select>
            </div>
          </div>
          @if (ruleKind() === 'quantity_x_unit_price') {
            <div class="wl-grid-2">
              <div class="wl-field">
                <label for="r-q">Quantity field</label>
                <div class="wl-field-box"><select #rq id="r-q" class="wl-native" (change)="ruleA.set(rq.value)">
                  <option value="" [selected]="!ruleA()">Choose</option>
                  @for (f of ofType('number'); track f.uid) {<option [value]="f.uid" [selected]="f.uid === ruleA()">{{ f.label }}</option>}
                </select></div>
              </div>
              <div class="wl-field">
                <label for="r-p">Unit price field</label>
                <div class="wl-field-box"><select #rp id="r-p" class="wl-native" (change)="ruleB.set(rp.value)">
                  <option value="" [selected]="!ruleB()">Choose</option>
                  @for (f of ofType('money'); track f.uid) {<option [value]="f.uid" [selected]="f.uid === ruleB()">{{ f.label }}</option>}
                </select></div>
              </div>
            </div>
          } @else if (ruleKind() === 'fare_x_people') {
            <div class="wl-grid-2">
              <div class="wl-field">
                <label for="r-f">Fare field</label>
                <div class="wl-field-box"><select #rf id="r-f" class="wl-native" (change)="ruleA.set(rf.value)">
                  <option value="" [selected]="!ruleA()">Choose</option>
                  @for (f of ofType('money'); track f.uid) {<option [value]="f.uid" [selected]="f.uid === ruleA()">{{ f.label }}</option>}
                </select></div>
              </div>
              <div class="wl-field">
                <label for="r-n">People field</label>
                <div class="wl-field-box"><select #rn id="r-n" class="wl-native" (change)="ruleB.set(rn.value)">
                  <option value="" [selected]="!ruleB()">Choose</option>
                  @for (f of ofType('count'); track f.uid) {<option [value]="f.uid" [selected]="f.uid === ruleB()">{{ f.label }}</option>}
                </select></div>
              </div>
            </div>
          }
          @if (errors().length) {
            <ul class="wl-error-text" role="alert">@for (e of errors(); track e) {<li>{{ e }}</li>}</ul>
          }
          <button type="button" class="wl-btn wl-btn-primary wl-btn-block" [disabled]="saving() || !dirty()" (click)="saveFields()">Save fields</button>
        }
      </section>
    </div>

    <wl-sheet [open]="itemOpen()" [title]="itemId() ? 'Edit item' : 'New item'" (closed)="itemOpen.set(false)">
      <div class="wl-field">
        <label for="i-name">Name</label>
        <div class="wl-field-box"><input #inm id="i-name" maxlength="40" [value]="itemName()" (input)="itemName.set(inm.value)" (keydown.enter)="saveItem()" /></div>
      </div>
      <div class="wl-field">
        <label for="i-unit">Unit (optional)</label>
        <div class="wl-field-box"><input #iu id="i-unit" maxlength="10" placeholder="kg" [value]="itemUnit()" (input)="itemUnit.set(iu.value)" /></div>
      </div>
      @if (itemId()) {
        <div class="wl-row-between">
          <div><div class="wl-menu-title">Archived</div><div class="wl-caption">Hidden when adding entries.</div></div>
          <wl-switch label="Archived" [checked]="itemArchived()" (checkedChange)="itemArchived.set($event)" />
        </div>
      }
      @if (itemError()) {
        <p class="wl-error-text" role="alert">{{ itemError() }}</p>
      }
      <button foot type="button" class="wl-btn wl-btn-primary wl-btn-block" (click)="saveItem()">Save</button>
    </wl-sheet>
  } @else {
    <wl-empty icon="tag" title="Category not found" />
  }`,
})
export class CategoryEditPage {
  readonly store = inject(Store);
  private readonly session = inject(Session);
  private readonly toasts = inject(Toasts);
  readonly id = input.required<string>();
  readonly fieldTypes = FIELD_TYPES;
  readonly rules: TotalRuleKind[] = ['amount', 'quantity_x_unit_price', 'fare_x_people'];

  readonly category = computed(() => this.store.categoryById().get(this.id()) ?? null);
  readonly items = computed(() => this.store.itemsAll().filter((i) => i.categoryId === this.id()).sort((a, b) => Number(a.archived) - Number(b.archived) || a.name.localeCompare(b.name)));
  readonly owner = computed(() => this.session.me()?.household?.role === 'owner');

  readonly drafts = signal<FieldDraft[]>([]);
  readonly ruleKind = signal<TotalRuleKind>('amount');
  readonly ruleA = signal('');
  readonly ruleB = signal('');
  readonly errors = signal<string[]>([]);
  readonly saving = signal(false);
  private loadedVersion = -1;
  private snapshot = '';

  readonly itemOpen = signal(false);
  readonly itemId = signal<string | null>(null);
  readonly itemName = signal('');
  readonly itemUnit = signal('');
  readonly itemArchived = signal(false);
  readonly itemError = signal<string | null>(null);

  readonly dirty = computed(() => this.state() !== this.snapshot);

  constructor() {
    effect(() => {
      const c = this.category();
      this.store.fieldSchemas();
      if (c && c.fieldVersion !== this.loadedVersion) untracked(() => this.load(c.id, c.fieldVersion));
    });
  }

  private state(): string {
    return JSON.stringify([this.drafts(), this.ruleKind(), this.ruleA(), this.ruleB()]);
  }

  private load(categoryId: string, version: number): void {
    const schema = this.store.schemaFor(categoryId, version);
    if (version && !schema.version) return; // schema not synced yet
    this.loadedVersion = version;
    const drafts = schema.fields.map((f) => ({ uid: uuid(), key: f.key, label: f.label, type: f.type, required: !!f.required, options: (f.options ?? []).join(', '), unit: f.unit ?? '' }));
    const uidOf = (key?: string) => drafts.find((d) => d.key === key)?.uid ?? '';
    const r = schema.totalRule;
    this.drafts.set(drafts);
    this.ruleKind.set(r.kind);
    this.ruleA.set(r.kind === 'quantity_x_unit_price' ? uidOf(r.quantity) : r.kind === 'fare_x_people' ? uidOf(r.fare) : '');
    this.ruleB.set(r.kind === 'quantity_x_unit_price' ? uidOf(r.unitPrice) : r.kind === 'fare_x_people' ? uidOf(r.people) : '');
    this.snapshot = this.state();
    this.errors.set([]);
  }

  typeLabel(t: FieldType): string {
    return TYPE_LABELS[t];
  }

  ruleLabel(r: TotalRuleKind): string {
    return RULE_LABELS[r];
  }

  ofType(t: FieldType): FieldDraft[] {
    return this.drafts().filter((d) => d.type === t);
  }

  setRule(v: string): void {
    this.ruleKind.set(v as TotalRuleKind);
    this.ruleA.set('');
    this.ruleB.set('');
  }

  addField(): void {
    this.drafts.update((d) => [...d, { uid: uuid(), key: null, label: '', type: 'text', required: false, options: '', unit: '' }]);
  }

  removeField(i: number): void {
    const uid = this.drafts()[i]?.uid;
    this.drafts.update((d) => d.filter((_, j) => j !== i));
    if (uid === this.ruleA()) this.ruleA.set('');
    if (uid === this.ruleB()) this.ruleB.set('');
  }

  moveField(i: number, by: number): void {
    this.drafts.update((d) => {
      const n = [...d];
      const j = i + by;
      if (j < 0 || j >= n.length) return d;
      [n[i], n[j]] = [n[j], n[i]];
      return n;
    });
  }

  updateField(i: number, patch: Partial<FieldDraft>): void {
    this.drafts.update((d) => d.map((f, j) => (j === i ? { ...f, ...patch } : f)));
  }

  setFieldType(i: number, v: string): void {
    this.updateField(i, { type: v as FieldType });
  }

  /** Stable keys: existing fields keep theirs; new ones come from the label. */
  private keys(): Map<string, string> {
    const used = new Set(this.drafts().filter((d) => d.key).map((d) => d.key!));
    const out = new Map<string, string>();
    for (const d of this.drafts()) {
      if (d.key) {
        out.set(d.uid, d.key);
        continue;
      }
      let base = d.label.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'field';
      if (!/^[a-z]/.test(base)) base = 'f_' + base;
      base = base.slice(0, 28);
      let key = base;
      for (let n = 2; used.has(key); n++) key = `${base}_${n}`;
      used.add(key);
      out.set(d.uid, key);
    }
    return out;
  }

  async saveFields(): Promise<void> {
    const keys = this.keys();
    const fields: FieldDef[] = this.drafts().map((d) => {
      const f: FieldDef = { key: keys.get(d.uid)!, label: d.label.trim(), type: d.type };
      if (d.required) f.required = true;
      if (d.type === 'choice') f.options = d.options.split(',').map((o) => o.trim()).filter(Boolean);
      if (d.type === 'number' && d.unit.trim()) f.unit = d.unit.trim();
      return f;
    });
    const k = this.ruleKind();
    const a = keys.get(this.ruleA());
    const b = keys.get(this.ruleB());
    const totalRule: TotalRule = k === 'quantity_x_unit_price' ? { kind: k, quantity: a, unitPrice: b } : k === 'fare_x_people' ? { kind: k, fare: a, people: b } : { kind: 'amount' };
    const errs = validateSchema({ fields, totalRule });
    if ((k !== 'amount') && (!a || !b)) errs.push('Pick both fields the total is worked out from');
    this.errors.set(errs);
    if (errs.length) return;
    this.saving.set(true);
    try {
      const r = await this.store.mutate((api) => api.put<{ category: { fieldVersion: number } }>(`/categories/${this.id()}/fields`, { fields, totalRule }));
      this.toasts.show(`Saved as version ${r.category.fieldVersion}. Older entries keep their fields.`, { ms: 5000 });
    } catch (e) {
      this.errors.set([errorText(e)]);
    } finally {
      this.saving.set(false);
    }
  }

  newItem(): void {
    this.itemId.set(null);
    this.itemName.set('');
    this.itemUnit.set('');
    this.itemArchived.set(false);
    this.itemError.set(null);
    this.itemOpen.set(true);
  }

  editItem(i: Item): void {
    this.itemId.set(i.id);
    this.itemName.set(i.name);
    this.itemUnit.set(i.unit ?? '');
    this.itemArchived.set(i.archived);
    this.itemError.set(null);
    this.itemOpen.set(true);
  }

  async saveItem(): Promise<void> {
    const name = this.itemName().trim();
    if (!name) return void this.itemError.set('Enter a name');
    const unit = this.itemUnit().trim() || null;
    try {
      const id = this.itemId();
      if (id) await this.store.mutate((api) => api.patch(`/items/${id}`, { name, unit, archived: this.itemArchived() }));
      else {
        const before = new Set(this.items().map((x) => x.id));
        // The API returns the existing item for a name already in this category.
        const r = await this.store.mutate((api) => api.post<Item>('/items', { id: uuid(), categoryId: this.id(), name, unit }));
        if (before.has(r.id)) this.toasts.show(`${r.name} is already in this category`);
      }
      this.itemOpen.set(false);
    } catch (e) {
      this.itemError.set(errorText(e));
    }
  }
}
