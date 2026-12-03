import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, signal, type OnInit } from '@angular/core';
import type { HealthInfo } from '@wallet/shared';
import { Api } from '../core/api';
import { Toasts, Updates } from '../core/ui-state';
import { WlAppBar, WlBanner } from '../ui/ui';
import { VERSION_INFO } from '../version.generated';

/** Which version is running here and on the server (FR-VER-1, FR-VER-3). */
@Component({
  selector: 'wl-about-page',
  imports: [DatePipe, WlAppBar, WlBanner],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<wl-appbar title="About" [back]="true" />
  <div class="wl-page">
    <div class="wl-hero">
      <span class="wl-label">Wallet</span>
      <span class="wl-amount wl-amount-hero">v{{ app.version }}</span>
      <span class="wl-caption">Family money manager</span>
    </div>
    @if (updates.available()) {
      <wl-banner tone="info" icon="refresh" title="New version available">
        <button type="button" class="wl-btn wl-btn-primary" (click)="updates.reload()">Reload now</button>
      </wl-banner>
    }
    <section class="wl-section">
      <div class="wl-section-head"><span class="wl-section-title">This app</span></div>
      <div class="wl-list">
        <div class="wl-prow"><span class="wl-prow-main"><span class="wl-prow-name">Version</span></span><span class="wl-prow-unit">{{ app.version }}</span></div>
        <div class="wl-prow"><span class="wl-prow-main"><span class="wl-prow-name">Build</span></span><span class="wl-prow-unit wl-mono">{{ app.sha }}</span></div>
        <div class="wl-prow"><span class="wl-prow-main"><span class="wl-prow-name">Built</span></span><span class="wl-prow-unit">{{ app.builtAt | date: 'd MMM y, h:mm a' }}</span></div>
      </div>
    </section>
    <section class="wl-section">
      <div class="wl-section-head"><span class="wl-section-title">Server</span></div>
      <div class="wl-list">
        @if (health(); as h) {
          <div class="wl-prow"><span class="wl-prow-main"><span class="wl-prow-name">Version</span></span><span class="wl-prow-unit">{{ h.version }}</span></div>
          <div class="wl-prow"><span class="wl-prow-main"><span class="wl-prow-name">Build</span></span><span class="wl-prow-unit wl-mono">{{ h.sha }}</span></div>
          <div class="wl-prow">
            <span class="wl-prow-main"><span class="wl-prow-name">Status</span><span class="wl-prow-meta">Database {{ h.db.reachable ? 'reachable' : 'not reachable' }} · migrations {{ h.db.migrations }}</span></span>
            <span class="wl-chip" [class.wl-chip-income]="h.status === 'ok'" [class.wl-chip-warning]="h.status !== 'ok'">{{ h.status === 'ok' ? 'OK' : 'Degraded' }}</span>
          </div>
        } @else {
          <div class="wl-list-empty">{{ healthError() ? 'The server is not reachable right now.' : 'Checking…' }}</div>
        }
      </div>
    </section>
    <div class="wl-stack">
      <button type="button" class="wl-btn wl-btn-block" [disabled]="checking()" (click)="check()">{{ checking() ? 'Checking…' : 'Check for updates' }}</button>
      <a class="wl-btn wl-btn-ghost wl-btn-block" href="https://github.com/mehaxan/wallet/releases" target="_blank" rel="noopener">What's new (release notes)</a>
    </div>
  </div>`,
})
export class AboutPage implements OnInit {
  private readonly api = inject(Api);
  private readonly toasts = inject(Toasts);
  readonly updates = inject(Updates);
  readonly app = VERSION_INFO;
  readonly health = signal<HealthInfo | null>(null);
  readonly healthError = signal(false);
  readonly checking = signal(false);

  ngOnInit(): void {
    this.api.get<HealthInfo>('/health').then((h) => this.health.set(h), () => this.healthError.set(true));
  }

  async check(): Promise<void> {
    this.checking.set(true);
    await this.updates.check();
    this.checking.set(false);
    if (!this.updates.available()) this.toasts.show('You have the latest version');
  }
}
