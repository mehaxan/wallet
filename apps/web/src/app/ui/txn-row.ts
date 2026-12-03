import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { describeValues, formatTaka, type Transaction } from '@wallet/shared';
import { Store } from '../core/store';
import { WlAmount, WlIcon } from './ui';

/** Icon for a category, falling back to its group's icon. */
export function categoryIcon(store: Store, categoryId: string | null | undefined): string {
  const c = categoryId ? store.categoryById().get(categoryId) : null;
  if (!c) return 'transfer';
  if (c.icon && c.icon !== 'tag') return c.icon;
  return store.rootOf(c.id)?.icon || 'tag';
}

/** One entry in a list (design: TransactionRow), with its sync status line. */
@Component({
  selector: 'wl-txn-row',
  imports: [WlAmount, WlIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { style: 'display: contents' },
  template: `<button type="button" class="wl-txn" (click)="pressed.emit(txn())">
    <span class="wl-txn-icon" [class]="'wl-txn-icon ' + txn().type" aria-hidden="true"><wl-icon [name]="icon()" /></span>
    <span class="wl-txn-main">
      <div class="wl-txn-title">{{ title() }}</div>
      <div class="wl-txn-meta">
        @if (status() === 'pending') {
          <span class="wl-sync wl-sync-pending">Saving… · </span>
        } @else if (status() === 'failed') {
          <span class="wl-sync wl-sync-failed">Not synced, tap to retry · </span>
        }
        {{ meta() }}
      </div>
    </span>
    <wl-amount [value]="txn().amount" [kind]="txn().type" />
    @if (showBy() && by()) {
      <span class="wl-txn-by" [title]="'Added by ' + by()">{{ by()!.charAt(0).toUpperCase() }}</span>
    }
  </button>`,
})
export class WlTxnRow {
  private readonly store = inject(Store);
  readonly txn = input.required<Transaction>();
  readonly showBy = input(true);
  readonly showDate = input(false);
  readonly pressed = output<Transaction>();

  readonly status = computed(() => this.store.txnStatus().get(this.txn().id) ?? null);
  readonly icon = computed(() => (this.txn().type === 'transfer' ? 'transfer' : categoryIcon(this.store, this.txn().categoryId)));
  readonly title = computed(() => {
    const t = this.txn();
    if (t.type === 'transfer') {
      const a = this.store.accountById();
      return `${a.get(t.accountId)?.name ?? 'Account'} → ${a.get(t.toAccountId ?? '')?.name ?? 'Account'}`;
    }
    const item = t.itemId ? this.store.itemById().get(t.itemId)?.name : null;
    const cat = this.store.categoryById().get(t.categoryId ?? '')?.name ?? 'Entry';
    return item ? `${item}` : t.note && !t.fields['from'] ? `${cat} · ${t.note}` : cat;
  });
  readonly meta = computed(() => {
    const t = this.txn();
    const parts: string[] = [];
    if (this.showDate()) parts.push(t.localDate.slice(8, 10) + ' ' + new Date(t.localDate + 'T00:00:00').toLocaleString('en', { month: 'short' }));
    if (t.type !== 'transfer') {
      const schema = this.store.schemaFor(t.categoryId, t.fieldVersion);
      const d = describeValues(schema, t.fields, (p) => formatTaka(p));
      if (t.itemId) parts.push(this.store.categoryById().get(t.categoryId ?? '')?.name ?? '');
      if (d) parts.push(d);
      parts.push(this.store.accountById().get(t.accountId)?.name ?? '');
    } else if (t.note) parts.push(t.note);
    if (t.splitGroupId) parts.push('Split');
    return parts.filter(Boolean).join(' · ');
  });
  readonly by = computed(() => (this.store.members().length > 1 ? this.store.memberName(this.txn().createdBy) : null));
}
