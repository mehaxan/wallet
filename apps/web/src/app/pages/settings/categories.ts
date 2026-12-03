import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import type { Category, CategoryKind } from '@wallet/shared';
import { errorText, uuid } from '../../core/api';
import { Session } from '../../core/session';
import { Store } from '../../core/store';
import { Toasts } from '../../core/ui-state';
import { categoryIcon } from '../../ui/txn-row';
import { WlAppBar, WlDialog, WlIcon, WlSeg, WlSelect, WlSheet } from '../../ui/ui';

export const CATEGORY_ICONS = [
  'food', 'groceries', 'transport', 'bills', 'home2', 'family', 'personal', 'health', 'education', 'gift', 'salary', 'cash',
  'bank', 'phone', 'card', 'savings', 'receipt', 'handshake', 'users', 'scale', 'tag', 'other',
];

type Mode = 'new-group' | 'new-child' | 'edit';

/** The two-level category tree: add, rename, reorder, archive, merge (FR-CAT-1/2). */
@Component({
  selector: 'wl-categories-page',
  imports: [WlAppBar, WlSeg, WlSheet, WlDialog, WlSelect, WlIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<wl-appbar title="Categories" [back]="true" subtitle="Groups and the categories inside them" />
  <div class="wl-page">
    <wl-seg label="Kind" [options]="kinds" [value]="kind()" (valueChange)="setKind($event)" />

    @for (g of groups(); track g.id; let gi = $index; let gl = $last) {
      <section class="wl-menu-group">
        <div class="wl-section-head">
          <span class="wl-section-title">{{ g.name }}</span>
          <span class="wl-row" style="gap: 0">
            <button type="button" class="wl-iconbtn" [attr.aria-label]="'Move ' + g.name + ' up'" [disabled]="gi === 0" (click)="move(g, -1)"><wl-icon name="arrowUp" [size]="18" /></button>
            <button type="button" class="wl-iconbtn" [attr.aria-label]="'Move ' + g.name + ' down'" [disabled]="gl" (click)="move(g, 1)"><wl-icon name="arrowDown" [size]="18" /></button>
            <button type="button" class="wl-iconbtn" [attr.aria-label]="'Edit ' + g.name" (click)="edit(g)"><wl-icon name="edit" [size]="18" /></button>
          </span>
        </div>
        <div class="wl-menu-list">
          @for (c of childrenOf(g.id); track c.id; let ci = $index; let cl = $last) {
            <div class="wl-menu">
              <span class="wl-menu-icon"><wl-icon [name]="icon(c.id)" /></span>
              <button type="button" class="wl-menu-main" style="background: none; border: 0; padding: 0; text-align: left; color: inherit; font: inherit; cursor: pointer" (click)="open(c)">
                <span class="wl-menu-title">{{ c.name }}</span>
                <span class="wl-menu-sub">{{ meta(c) }}</span>
              </button>
              <button type="button" class="wl-iconbtn" [attr.aria-label]="'Move ' + c.name + ' up'" [disabled]="ci === 0" (click)="move(c, -1)"><wl-icon name="arrowUp" [size]="18" /></button>
              <button type="button" class="wl-iconbtn" [attr.aria-label]="'Move ' + c.name + ' down'" [disabled]="cl" (click)="move(c, 1)"><wl-icon name="arrowDown" [size]="18" /></button>
              <button type="button" class="wl-iconbtn" [attr.aria-label]="'Edit ' + c.name" (click)="edit(c)"><wl-icon name="more" [size]="18" /></button>
            </div>
          } @empty {
            <button type="button" class="wl-menu" (click)="open(g)">
              <span class="wl-menu-main"><span class="wl-menu-title">Items and fields</span><span class="wl-menu-sub">{{ meta(g) }}</span></span>
              <wl-icon name="chevronRight" cls="wl-menu-chev" />
            </button>
          }
          <button type="button" class="wl-menu" (click)="startNew('new-child', g)">
            <span class="wl-menu-icon"><wl-icon name="plus" /></span>
            <span class="wl-menu-main"><span class="wl-menu-title">Add to {{ g.name }}</span></span>
          </button>
        </div>
      </section>
    }
    <button type="button" class="wl-btn" (click)="startNew('new-group', null)"><wl-icon name="plus" [size]="18" /> Add group</button>

    @if (archived().length) {
      <button type="button" class="wl-btn wl-btn-ghost wl-more-toggle" [attr.aria-expanded]="showArchived()" (click)="showArchived.set(!showArchived())">Archived ({{ archived().length }})</button>
      @if (showArchived()) {
        <div class="wl-menu-list">
          @for (c of archived(); track c.id) {
            <div class="wl-menu">
              <span class="wl-menu-main"><span class="wl-menu-title">{{ path(c.id) }}</span></span>
              <button type="button" class="wl-btn" (click)="unarchive(c)">Restore</button>
            </div>
          }
        </div>
      }
    }
  </div>

  <wl-sheet [open]="mode() !== null" [title]="sheetTitle()" (closed)="mode.set(null)">
    <div class="wl-field">
      <label for="c-name">Name</label>
      <div class="wl-field-box"><input #cn id="c-name" maxlength="40" [value]="name()" (input)="name.set(cn.value)" (keydown.enter)="save()" /></div>
    </div>
    <div class="wl-stack">
      <span class="wl-label">Icon</span>
      <div class="wl-catgrid" role="group" aria-label="Icon">
        @for (i of icons; track i) {
          <button type="button" class="wl-cat" [class]="'wl-cat ' + kind()" [class.is-on]="iconName() === i" [attr.aria-pressed]="iconName() === i" [attr.aria-label]="i" (click)="iconName.set(i)">
            <span class="wl-cat-disc"><wl-icon [name]="i" [size]="22" /></span>
          </button>
        }
      </div>
    </div>
    @if (mode() === 'edit' && target(); as t) {
      @if (t.parentId) {
        <div class="wl-field">
          <label for="c-parent">Group</label>
          <div class="wl-field-box">
            <select #cp id="c-parent" class="wl-native" (change)="parentId.set(cp.value)">
              @for (g of groups(); track g.id) {
                <option [value]="g.id" [selected]="g.id === parentId()">{{ g.name }}</option>
              }
            </select>
          </div>
        </div>
      }
      <div class="wl-grid-2">
        @if (!t.system) {
          <button type="button" class="wl-btn" (click)="merging.set(true)">Merge into…</button>
          <button type="button" class="wl-btn wl-btn-danger" (click)="archive(t)">Archive</button>
        } @else {
          <p class="wl-caption">Wallet uses {{ t.name }} itself, so it can't be archived or merged.</p>
        }
      </div>
    }
    @if (error()) {
      <p class="wl-error-text" role="alert">{{ error() }}</p>
    }
    <button foot type="button" class="wl-btn wl-btn-primary wl-btn-block" [disabled]="busy()" (click)="save()">Save</button>
  </wl-sheet>

  <wl-dialog [open]="merging()" [title]="'Merge ' + (target()?.name ?? '') + '?'" confirmLabel="Merge" [destructive]="true" [busy]="busy()" (confirmed)="merge()" (cancelled)="merging.set(false)">
    <p>Its entries, items, budgets and templates move to the category you pick, and it is archived. This can't be undone.</p>
    <wl-select label="Merge into" [options]="mergeOptions()" [value]="mergeInto()" (valueChange)="mergeInto.set($event)" [clearable]="false" />
  </wl-dialog>`,
})
export class CategoriesPage {
  readonly store = inject(Store);
  private readonly session = inject(Session);
  private readonly toasts = inject(Toasts);
  private readonly router = inject(Router);
  readonly icons = CATEGORY_ICONS;
  readonly kinds = [{ value: 'expense', label: 'Expenses', tone: 'expense' }, { value: 'income', label: 'Income', tone: 'income' }];

  readonly kind = signal<CategoryKind>('expense');
  readonly mode = signal<Mode | null>(null);
  readonly target = signal<Category | null>(null);
  readonly parentId = signal<string | null>(null);
  readonly name = signal('');
  readonly iconName = signal('tag');
  readonly error = signal<string | null>(null);
  readonly busy = signal(false);
  readonly merging = signal(false);
  readonly mergeInto = signal<string | null>(null);
  readonly showArchived = signal(false);

  readonly groups = computed(() => this.store.categories().filter((c) => !c.parentId && c.kind === this.kind()));
  readonly archived = computed(() => this.store.categoriesAll().filter((c) => c.archived && c.kind === this.kind()));
  readonly mergeOptions = computed(() => {
    const t = this.target();
    const cats = this.store.categories();
    return cats.filter((c) => c.kind === this.kind() && c.id !== t?.id && !cats.some((k) => k.parentId === c.id)).map((c) => ({ value: c.id, label: this.store.categoryPath(c.id) }));
  });
  readonly sheetTitle = computed(() => (this.mode() === 'new-group' ? 'New group' : this.mode() === 'new-child' ? `New category in ${this.store.categoryById().get(this.parentId() ?? '')?.name ?? ''}` : 'Edit category'));

  setKind(v: string): void {
    this.kind.set(v as CategoryKind);
  }

  childrenOf(id: string): Category[] {
    return this.store.categories().filter((c) => c.parentId === id);
  }

  icon(id: string): string {
    return categoryIcon(this.store, id);
  }

  path(id: string): string {
    return this.store.categoryPath(id);
  }

  meta(c: Category): string {
    const items = this.store.items().filter((i) => i.categoryId === c.id).length;
    const fields = this.store.schemaFor(c.id).fields.length;
    return [items ? `${items} item${items > 1 ? 's' : ''}` : null, fields ? `${fields} field${fields > 1 ? 's' : ''}` : null, c.system ? 'Built in' : null].filter(Boolean).join(' · ') || 'No items or fields';
  }

  open(c: Category): void {
    void this.router.navigate(['/settings/categories', c.id]);
  }

  startNew(mode: Mode, group: Category | null): void {
    this.mode.set(mode);
    this.target.set(null);
    this.parentId.set(group?.id ?? null);
    this.name.set('');
    this.iconName.set(group?.icon ?? 'tag');
    this.error.set(null);
  }

  edit(c: Category): void {
    this.mode.set('edit');
    this.target.set(c);
    this.parentId.set(c.parentId);
    this.name.set(c.name);
    this.iconName.set(c.icon || 'tag');
    this.error.set(null);
  }

  async save(): Promise<void> {
    const name = this.name().trim();
    if (!name) return void this.error.set('Enter a name');
    this.busy.set(true);
    try {
      const t = this.target();
      if (this.mode() === 'edit' && t) {
        const patch: Record<string, unknown> = { name, icon: this.iconName() };
        if (t.parentId && this.parentId() && this.parentId() !== t.parentId) patch['parentId'] = this.parentId();
        await this.store.mutate((api) => api.patch(`/categories/${t.id}`, patch));
      } else {
        const siblings = this.mode() === 'new-group' ? this.groups() : this.childrenOf(this.parentId() ?? '');
        await this.store.mutate((api) => api.post('/categories', {
          id: uuid(), name, kind: this.kind(), icon: this.iconName(), parentId: this.mode() === 'new-child' ? this.parentId() : null,
          sortOrder: siblings.reduce((m, c) => Math.max(m, c.sortOrder), 0) + 1,
        }));
      }
      this.mode.set(null);
      this.toasts.show('Saved');
    } catch (e) {
      this.error.set(errorText(e));
    } finally {
      this.busy.set(false);
    }
  }

  async move(c: Category, by: number): Promise<void> {
    const siblings = c.parentId ? this.childrenOf(c.parentId) : this.groups();
    const i = siblings.findIndex((s) => s.id === c.id);
    const j = i + by;
    if (i < 0 || j < 0 || j >= siblings.length) return;
    const ids = siblings.map((s) => s.id);
    [ids[i], ids[j]] = [ids[j], ids[i]];
    try {
      await this.store.mutate((api) => api.post('/categories/reorder', { ids }));
    } catch (e) {
      this.toasts.error(errorText(e));
    }
  }

  async archive(c: Category): Promise<void> {
    if (!c.parentId && this.childrenOf(c.id).length) return void this.error.set('Archive or move the categories in this group first');
    try {
      await this.store.mutate((api) => api.patch(`/categories/${c.id}`, { archived: true }));
      this.mode.set(null);
      this.toasts.show(`Archived ${c.name}`, { actionLabel: 'Undo', action: () => void this.unarchive(c) });
    } catch (e) {
      this.error.set(errorText(e));
    }
  }

  async unarchive(c: Category): Promise<void> {
    try {
      await this.store.mutate((api) => api.patch(`/categories/${c.id}`, { archived: false }));
    } catch (e) {
      this.toasts.error(errorText(e));
    }
  }

  async merge(): Promise<void> {
    const t = this.target();
    const into = this.mergeInto();
    if (!t || !into) return;
    this.busy.set(true);
    try {
      const r = await this.store.mutate((api) => api.post<{ movedEntries: number }>(`/categories/${t.id}/merge`, { intoId: into }));
      this.merging.set(false);
      this.mode.set(null);
      this.toasts.show(`Merged into ${this.store.categoryPath(into)} · ${r.movedEntries} entries moved`);
    } catch (e) {
      this.toasts.error(errorText(e));
    } finally {
      this.busy.set(false);
    }
  }

  get isOwner(): boolean {
    return this.session.isOwner;
  }
}
