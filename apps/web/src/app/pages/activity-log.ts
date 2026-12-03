import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { formatDay, formatRelativeDay, formatTaka, formatTime, todayLocal, toLocalDate, type ChangeLogEntry } from '@wallet/shared';
import { Api, errorText } from '../core/api';
import { Store } from '../core/store';
import { WlAppBar, WlChips, WlEmpty, WlSelect } from '../ui/ui';

const ENTITIES: Record<string, string> = {
  transaction: 'Entry', account: 'Account', category: 'Category', item: 'Item', template: 'Template', budget: 'Budget', household: 'Household',
};
const ACTIONS: Record<string, string> = {
  create: 'added', update: 'changed', delete: 'deleted', restore: 'restored', merge: 'merged', skip: 'skipped', export: 'exported data from', reorder: 'reordered',
};

/** Who changed what in the household, newest first (FR-HHD-3). */
@Component({
  selector: 'wl-activity-log-page',
  imports: [WlAppBar, WlChips, WlSelect, WlEmpty],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<wl-appbar title="Activity log" [back]="true" subtitle="Every change, by everyone" />
  <div class="wl-page">
    <wl-chips label="What" [options]="entityOptions" [value]="entity()" (valueChange)="entity.set($event)" />
    @if (store.members().length > 1) {
      <wl-select label="Who" placeholder="Everyone" [options]="memberOptions()" [value]="userId()" (valueChange)="userId.set($event)" />
    }
    @if (error()) {
      <wl-empty icon="offline" title="Can't load the log" [body]="error()" />
    } @else if (loaded() && !rows().length) {
      <wl-empty icon="history" title="No changes yet" />
    }
    <div>
      @for (h of rows(); track h.id; let last = $last) {
        <div class="wl-hist" [class.is-last]="last">
          <div class="wl-hist-rail"><span class="wl-avatar" style="width: 28px; height: 28px; font-size: 12px">{{ (h.userName ?? '?').charAt(0).toUpperCase() }}</span></div>
          <div class="wl-hist-main">
            <div class="wl-hist-head"><span class="wl-hist-who">{{ h.userName ?? 'System' }}</span><span class="wl-hist-when">{{ at(h.at) }}</span></div>
            <div class="wl-hist-what">{{ what(h) }}</div>
            @if (h.action === 'update' && h.field) {
              <div class="wl-hist-change"><span class="wl-hist-from">{{ show(h.field, h.oldValue) }}</span> → {{ show(h.field, h.newValue) }}</div>
            }
          </div>
        </div>
      }
    </div>
    @if (hasMore()) {
      <button type="button" class="wl-btn" [disabled]="loading()" (click)="load(true)">{{ loading() ? 'Loading…' : 'Load more' }}</button>
    }
  </div>`,
})
export class ActivityLogPage {
  readonly store = inject(Store);
  private readonly api = inject(Api);
  readonly today = todayLocal();
  readonly entityOptions = Object.entries(ENTITIES).map(([value, label]) => ({ value, label }));
  readonly entity = signal<string | null>(null);
  readonly userId = signal<string | null>(null);
  readonly rows = signal<ChangeLogEntry[]>([]);
  readonly loading = signal(false);
  readonly loaded = signal(false);
  readonly hasMore = signal(false);
  readonly error = signal<string | null>(null);
  readonly memberOptions = computed(() => this.store.members().map((m) => ({ value: m.userId, label: m.name })));

  constructor() {
    effect(() => {
      this.entity();
      this.userId();
      untracked(() => void this.load(false));
    });
  }

  async load(more: boolean): Promise<void> {
    const params = new URLSearchParams();
    if (this.entity()) params.set('entity', this.entity()!);
    if (this.userId()) params.set('userId', this.userId()!);
    const last = this.rows()[this.rows().length - 1];
    if (more && last) params.set('before', String(last.id));
    this.loading.set(true);
    try {
      const page = await this.api.get<ChangeLogEntry[]>(`/activity-log?${params}`);
      this.rows.set(more ? [...this.rows(), ...page] : page);
      this.hasMore.set(page.length >= 100);
      this.error.set(null);
    } catch (e) {
      this.error.set(errorText(e));
    } finally {
      this.loading.set(false);
      this.loaded.set(true);
    }
  }

  at(iso: string): string {
    return `${formatRelativeDay(toLocalDate(iso), this.today)} ${formatTime(iso)}`;
  }

  /** "Added entry Groceries", "Changed account Cash: name". */
  what(h: ChangeLogEntry): string {
    const kind = (ENTITIES[h.entity] ?? h.entity).toLowerCase();
    const verb = ACTIONS[h.action] ?? h.action;
    const name = this.nameOf(h);
    const field = h.action === 'update' && h.field ? ` (${h.field.replace(/([A-Z])/g, ' $1').toLowerCase()})` : '';
    return `${verb.charAt(0).toUpperCase() + verb.slice(1)} ${kind}${name ? ' ' + name : ''}${field}`;
  }

  private nameOf(h: ChangeLogEntry): string {
    const s = this.store;
    switch (h.entity) {
      case 'transaction': {
        const t = s.txnById().get(h.entityId);
        return t ? `${t.type === 'transfer' ? 'transfer' : s.categoryPath(t.categoryId)} · ${formatTaka(t.amount)}` : '';
      }
      case 'account':
        return s.accountById().get(h.entityId)?.name ?? '';
      case 'category':
        return s.categoryById().get(h.entityId) ? s.categoryPath(h.entityId) : '';
      case 'item':
        return s.itemById().get(h.entityId)?.name ?? '';
      case 'template':
        return s.templatesAll().find((t) => t.id === h.entityId)?.name ?? '';
      case 'household':
        return s.household()?.name ?? '';
      default:
        return '';
    }
  }

  show(field: string, v: unknown): string {
    if (v === null || v === undefined || v === '') return 'none';
    if ((field === 'amount' || field === 'limit' || field === 'openingBalance') && typeof v === 'number') return formatTaka(v);
    if (field === 'accountId' || field === 'toAccountId') return this.store.accountById().get(String(v))?.name ?? 'an account';
    if (field === 'categoryId' || field === 'parentId') return this.store.categoryById().get(String(v)) ? this.store.categoryPath(String(v)) : 'a category';
    if (field === 'itemId') return this.store.itemById().get(String(v))?.name ?? 'an item';
    if ((field === 'localDate' || field === 'openingDate') && typeof v === 'string') return formatDay(v);
    if (Array.isArray(v)) return v.join(', ') || 'none';
    if (typeof v === 'object') return Object.entries(v as Record<string, unknown>).filter(([, x]) => x !== null && x !== '').map(([k, x]) => `${k}: ${x}`).join(', ') || 'none';
    return String(v);
  }
}
