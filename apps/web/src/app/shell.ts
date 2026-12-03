import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { NavigationEnd, Router, RouterLink, RouterOutlet } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { filter, map } from 'rxjs';
import { Session } from './core/session';
import { Store } from './core/store';
import { WlIcon } from './ui/ui';

const NAV = [
  { id: '', label: 'Home', icon: 'home' },
  { id: 'activity', label: 'Activity', icon: 'activity' },
  { id: 'budgets', label: 'Budgets', icon: 'budgets' },
  { id: 'reports', label: 'Reports', icon: 'chart' },
  { id: 'more', label: 'More', icon: 'more' },
];

/** Signed-in frame: bottom nav on phones, side rail from 840px (design: BottomNav, SideRail, Fab). */
@Component({
  selector: 'wl-shell',
  imports: [RouterOutlet, RouterLink, WlIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div class="wl-app">
    <nav class="wl-rail" aria-label="Main">
      <div class="wl-rail-brand">Wallet</div>
      <a class="wl-btn wl-btn-primary wl-btn-block" routerLink="/add"><wl-icon name="plus" [size]="18" /> Add entry</a>
      <div class="wl-rail-items">
        @for (it of nav; track it.id) {
          <a class="wl-rail-item" [class.is-on]="tab() === it.id" [attr.aria-current]="tab() === it.id ? 'page' : null" [routerLink]="'/' + it.id"><wl-icon [name]="it.icon" [size]="22" /> {{ it.label }}</a>
        }
      </div>
      <div class="wl-rail-foot">{{ household() }}</div>
    </nav>
    <main class="wl-main" id="main">
      @if (store.failedCount()) {
        <a class="wl-sync-strip is-failed" routerLink="/more/sync">{{ store.failedCount() }} change{{ store.failedCount() > 1 ? 's' : '' }} could not be saved · Review</a>
      } @else if (store.syncState() === 'offline') {
        <div class="wl-sync-strip">Offline{{ store.pendingCount() ? ' · ' + store.pendingCount() + ' waiting to sync' : '' }}</div>
      }
      <router-outlet />
    </main>
    @if (showFab()) {
      <a class="wl-fab" routerLink="/add" aria-label="Add entry"><wl-icon name="plus" [size]="26" /></a>
    }
    <nav class="wl-bnav" aria-label="Main">
      @for (it of nav; track it.id) {
        <a class="wl-bnav-item" [class.is-on]="tab() === it.id" [attr.aria-current]="tab() === it.id ? 'page' : null" [routerLink]="'/' + it.id">
          <span class="wl-bnav-pill"><wl-icon [name]="it.icon" [size]="22" /></span>
          <span class="wl-bnav-label">{{ it.label }}</span>
        </a>
      }
    </nav>
  </div>`,
})
export class Shell {
  readonly store = inject(Store);
  private readonly session = inject(Session);
  private readonly router = inject(Router);
  readonly nav = NAV;
  private readonly url = toSignal(this.router.events.pipe(filter((e) => e instanceof NavigationEnd), map((e) => e.urlAfterRedirects)), { initialValue: this.router.url });
  readonly tab = computed(() => {
    const seg = this.url().split(/[/?#]/)[1] ?? '';
    return NAV.some((n) => n.id === seg) ? seg : seg === 'review' || seg === 'trends' ? 'reports' : seg === 'entry' || seg === 'search' || seg === 'split' ? 'activity' : seg === 'add' ? 'none' : 'more';
  });
  readonly showFab = computed(() => ['/', '/activity', '/budgets'].includes(this.url().split(/[?#]/)[0]));
  readonly household = computed(() => this.store.household()?.name ?? '');
  private readonly started = signal(false);

  constructor() {
    effect(() => {
      const me = this.session.me();
      if (me && !this.started()) {
        this.started.set(true);
        void this.store.start(me.user.id);
      }
    });
  }
}
