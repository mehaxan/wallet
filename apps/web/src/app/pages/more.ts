import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { Router } from '@angular/router';
import { Session } from '../core/session';
import { Store } from '../core/store';
import { WlAppBar, WlMenuRow } from '../ui/ui';
import { VERSION_INFO } from '../version.generated';

/** Everything that isn't a tab, plus the features coming later. */
@Component({
  selector: 'wl-more-page',
  imports: [WlAppBar, WlMenuRow],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<wl-appbar title="More" [subtitle]="subtitle()" />
  <div class="wl-page">
    <section class="wl-menu-group">
      <div class="wl-section-head"><span class="wl-section-title">Money</span></div>
      <div class="wl-menu-list">
        <wl-menu-row icon="wallet" title="Accounts" subtitle="Balances, add and archive, count cash" (pressed)="go('/accounts')" />
        <wl-menu-row icon="handshake" title="Loans and dues" [subtitle]="loansSub()" (pressed)="go('/loans')" />
        <wl-menu-row icon="repeat" title="Templates and recurring" subtitle="Rent, salary and other repeats" (pressed)="go('/templates')" />
        <wl-menu-row icon="budgets" title="Budgets" (pressed)="go('/budgets')" />
        <wl-menu-row icon="search" title="Search" subtitle="Find any entry" (pressed)="go('/search')" />
      </div>
    </section>
    <section class="wl-menu-group">
      <div class="wl-section-head"><span class="wl-section-title">Reports</span></div>
      <div class="wl-menu-list">
        <wl-menu-row icon="chart" title="Reports" subtitle="By category, person, account; CSV and PDF" (pressed)="go('/reports')" />
        <wl-menu-row icon="history" title="Trends" subtitle="Month by month" (pressed)="go('/trends')" />
        <wl-menu-row icon="calendar" title="Weekly review" (pressed)="go('/review')" />
      </div>
    </section>
    <section class="wl-menu-group">
      <div class="wl-section-head"><span class="wl-section-title">Household</span></div>
      <div class="wl-menu-list">
        <wl-menu-row icon="users" title="Family" [subtitle]="familySub()" (pressed)="go('/settings/family')" />
        <wl-menu-row icon="tag" title="Categories" subtitle="Groups, items and fields" (pressed)="go('/settings/categories')" />
        <wl-menu-row icon="activity" title="Activity log" subtitle="Who changed what" (pressed)="go('/activity-log')" />
      </div>
    </section>
    <section class="wl-menu-group">
      <div class="wl-section-head"><span class="wl-section-title">App</span></div>
      <div class="wl-menu-list">
        <wl-menu-row icon="lock" title="Security and devices" subtitle="Password, backup codes, auto-lock" (pressed)="go('/settings/security')" />
        <wl-menu-row icon="bell" title="Reminders" subtitle="Notifications on this device" (pressed)="go('/settings/reminders')" />
        <wl-menu-row icon="sun" title="Appearance" subtitle="Dark or light" (pressed)="go('/settings/appearance')" />
        @if (session.isOwner) {
          <wl-menu-row icon="download" title="Backup and export" (pressed)="go('/settings/data')" />
        }
        <wl-menu-row icon="cloud" title="Waiting to sync" [subtitle]="syncSub()" (pressed)="go('/more/sync')" />
      </div>
    </section>
    <section class="wl-menu-group">
      <div class="wl-section-head"><span class="wl-section-title">Coming later</span></div>
      <div class="wl-menu-list">
        <wl-menu-row icon="goals" title="Goals" [later]="true" />
        <wl-menu-row icon="receipt" title="Receipts and attachments" [later]="true" />
        <wl-menu-row icon="scale" title="Price tracking" [later]="true" />
        <wl-menu-row icon="file" title="Bangla language" [later]="true" />
      </div>
    </section>
    <section class="wl-menu-group">
      <div class="wl-menu-list">
        <wl-menu-row icon="info" title="About" [subtitle]="'Version ' + version" (pressed)="go('/about')" />
        <wl-menu-row icon="logout" title="Sign out" [subtitle]="'Signed in as ' + (session.me()?.user?.name ?? '')" [chevron]="false" (pressed)="signOut()" />
      </div>
    </section>
  </div>`,
})
export class MorePage {
  readonly session = inject(Session);
  private readonly store = inject(Store);
  private readonly router = inject(Router);
  readonly version = VERSION_INFO.version;
  readonly subtitle = computed(() => this.store.household()?.name ?? null);
  readonly familySub = computed(() => {
    const n = this.store.members().length;
    return n === 1 ? 'Just you · invite a Member' : `${n} people`;
  });
  readonly loansSub = computed(() => {
    const open = this.store.loans().filter((a) => (this.store.balances().get(a.id) ?? a.openingBalance) !== 0).length;
    return open ? `${open} open` : 'Lent, borrowed, shop dues';
  });
  readonly syncSub = computed(() => {
    const p = this.store.pendingCount();
    const f = this.store.failedCount();
    if (f) return `${f} could not be saved`;
    return p ? `${p} waiting` : 'Everything is saved';
  });

  go(url: string): void {
    void this.router.navigateByUrl(url);
  }

  async signOut(): Promise<void> {
    const id = this.session.me()?.user.id;
    await this.session.signOut();
    if (id) await this.store.wipe(id);
    await this.router.navigateByUrl('/signin');
  }
}
