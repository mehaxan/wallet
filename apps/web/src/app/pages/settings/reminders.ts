import { ChangeDetectionStrategy, Component, inject, signal, type OnInit } from '@angular/core';
import { SwPush } from '@angular/service-worker';
import { firstValueFrom } from 'rxjs';
import { Api, ApiError, errorText, uuid } from '../../core/api';
import { Toasts } from '../../core/ui-state';
import { WlAppBar, WlBanner, WlSwitch } from '../../ui/ui';

interface PushPrefs {
  dailyNudge: boolean;
  dailyTime: string;
  budgetAlerts: boolean;
  bills: boolean;
  weeklyReview: boolean;
}

const DEFAULTS: PushPrefs = { dailyNudge: false, dailyTime: '21:00', budgetAlerts: true, bills: true, weeklyReview: true };
const ID_KEY = 'wl-push-id';
type ToggleKey = 'dailyNudge' | 'budgetAlerts' | 'bills' | 'weeklyReview';

/** Web push reminders, set per device (FR-NTF-1 to 4). */
@Component({
  selector: 'wl-settings-reminders-page',
  imports: [WlAppBar, WlBanner, WlSwitch],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<wl-appbar title="Reminders" [back]="true" />
  <div class="wl-page">
    @if (!supported) {
      <wl-banner tone="warning" icon="bell" title="Not available here">Notifications need the installed app (Add to Home Screen) and a production build. On iPhone, install Wallet from Safari first.</wl-banner>
    } @else if (serverOff()) {
      <wl-banner tone="warning" icon="bell" title="Not set up on the server">The Owner needs to add push keys (VAPID) to the server settings.</wl-banner>
    } @else if (denied()) {
      <wl-banner tone="danger" icon="bell" title="Notifications are blocked">Allow notifications for Wallet in your phone or browser settings, then come back.</wl-banner>
    } @else if (!subId()) {
      <div class="wl-card wl-stack">
        <span class="wl-card-label">This device</span>
        <span class="wl-caption">Get a nudge to record the day, alerts near a budget limit, bill reminders and the weekly review. Nothing is sent to other people's phones.</span>
        <button type="button" class="wl-btn wl-btn-primary wl-btn-block" [disabled]="busy()" (click)="enable()">{{ busy() ? 'Turning on…' : 'Turn on reminders' }}</button>
      </div>
    } @else {
      <div class="wl-menu-list">
        <div class="wl-menu">
          <span class="wl-menu-main"><span class="wl-menu-title">Daily nudge</span><span class="wl-menu-sub">If nothing was recorded today</span></span>
          <wl-switch label="Daily nudge" [checked]="prefs().dailyNudge" (toggled)="toggle('dailyNudge', $event)" />
        </div>
        @if (prefs().dailyNudge) {
          <div class="wl-menu">
            <label class="wl-menu-main" for="rm-time"><span class="wl-menu-title">Time</span></label>
            <input id="rm-time" type="time" class="wl-btn" [value]="prefs().dailyTime" (change)="setTime($event)" />
          </div>
        }
        <div class="wl-menu">
          <span class="wl-menu-main"><span class="wl-menu-title">Budget alerts</span><span class="wl-menu-sub">At 80% and when over</span></span>
          <wl-switch label="Budget alerts" [checked]="prefs().budgetAlerts" (toggled)="toggle('budgetAlerts', $event)" />
        </div>
        <div class="wl-menu">
          <span class="wl-menu-main"><span class="wl-menu-title">Bills due</span><span class="wl-menu-sub">Recurring entries due today, at 9 am</span></span>
          <wl-switch label="Bills due" [checked]="prefs().bills" (toggled)="toggle('bills', $event)" />
        </div>
        <div class="wl-menu">
          <span class="wl-menu-main"><span class="wl-menu-title">Weekly review</span><span class="wl-menu-sub">Last day of the week, 8 pm</span></span>
          <wl-switch label="Weekly review" [checked]="prefs().weeklyReview" (toggled)="toggle('weeklyReview', $event)" />
        </div>
      </div>
      <div class="wl-stack">
        <button type="button" class="wl-btn wl-btn-block" [disabled]="busy()" (click)="test()">Send a test</button>
        <button type="button" class="wl-btn wl-btn-ghost wl-btn-block" [disabled]="busy()" (click)="disable()">Turn off on this device</button>
      </div>
    }
    @if (error()) {
      <p class="wl-error-text" role="alert">{{ error() }}</p>
    }
  </div>`,
})
export class RemindersPage implements OnInit {
  private readonly api = inject(Api);
  private readonly toasts = inject(Toasts);
  private readonly push = inject(SwPush, { optional: true });
  readonly supported = !!this.push?.isEnabled;
  readonly serverOff = signal(false);
  readonly denied = signal(typeof Notification !== 'undefined' && Notification.permission === 'denied');
  readonly subId = signal<string | null>(localStorage.getItem(ID_KEY));
  readonly prefs = signal<PushPrefs>(DEFAULTS);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);

  async ngOnInit(): Promise<void> {
    if (!this.supported) return;
    try {
      const key = await this.api.get<{ enabled: boolean; publicKey: string | null }>('/push/key');
      this.serverOff.set(!key.enabled || !key.publicKey);
      const id = this.subId();
      if (!id) return;
      const sub = await firstValueFrom(this.push!.subscription);
      if (!sub) return this.forget();
      const r = await this.api.get<{ id: string; prefs: PushPrefs }>(`/push/subscriptions/${id}`);
      this.prefs.set(r.prefs);
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) this.forget();
      else this.error.set(errorText(e));
    }
  }

  private forget(): void {
    localStorage.removeItem(ID_KEY);
    this.subId.set(null);
  }

  private async run(fn: () => Promise<void>): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      await fn();
    } catch (e) {
      this.error.set(e instanceof ApiError ? e.message : 'Could not change notifications on this device.');
    } finally {
      this.busy.set(false);
    }
  }

  enable(): Promise<void> {
    return this.run(async () => {
      const key = await this.api.get<{ enabled: boolean; publicKey: string | null }>('/push/key');
      if (!key.enabled || !key.publicKey) return this.serverOff.set(true);
      let sub: PushSubscription;
      try {
        sub = await this.push!.requestSubscription({ serverPublicKey: key.publicKey });
      } catch {
        this.denied.set(typeof Notification !== 'undefined' && Notification.permission === 'denied');
        throw new Error('Notifications were not allowed');
      }
      const id = this.subId() ?? uuid();
      const r = await this.api.post<{ id: string; prefs: PushPrefs }>('/push/subscriptions', { id, subscription: sub.toJSON(), prefs: this.prefs() });
      localStorage.setItem(ID_KEY, r.id);
      this.subId.set(r.id);
      this.prefs.set(r.prefs);
      this.toasts.show('Reminders are on');
    });
  }

  private save(next: PushPrefs): Promise<void> {
    const prev = this.prefs();
    this.prefs.set(next);
    return this.run(async () => {
      try {
        const r = await this.api.patch<{ id: string; prefs: PushPrefs }>(`/push/subscriptions/${this.subId()}`, next);
        this.prefs.set(r.prefs);
      } catch (e) {
        this.prefs.set(prev);
        throw e;
      }
    });
  }

  toggle(key: ToggleKey, on: boolean): Promise<void> {
    return this.save({ ...this.prefs(), [key]: on });
  }

  setTime(e: Event): Promise<void> {
    const v = (e.target as HTMLInputElement).value;
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(v)) return Promise.resolve();
    return this.save({ ...this.prefs(), dailyTime: v });
  }

  test(): Promise<void> {
    return this.run(async () => {
      const r = await this.api.post<{ sent: number }>('/push/test');
      this.toasts.show(r.sent ? 'Test sent' : 'Nothing was sent. Is the server set up?');
    });
  }

  disable(): Promise<void> {
    return this.run(async () => {
      const id = this.subId();
      if (id) await this.api.delete(`/push/subscriptions/${id}`);
      try {
        await this.push?.unsubscribe();
      } catch {
        // already gone
      }
      this.forget();
      this.toasts.show('Reminders are off on this device');
    });
  }
}
