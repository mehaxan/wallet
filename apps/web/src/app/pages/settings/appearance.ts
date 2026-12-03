import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Theme, type ThemePref } from '../../core/ui-state';
import { WlAppBar, WlSeg } from '../../ui/ui';

/** Dark, light, or follow the phone (FR-SET-4). */
@Component({
  selector: 'wl-settings-appearance-page',
  imports: [WlAppBar, WlSeg],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<wl-appbar title="Appearance" [back]="true" />
  <div class="wl-page">
    <div class="wl-card wl-stack">
      <span class="wl-card-label">Theme</span>
      <wl-seg label="Theme" [options]="options" [value]="theme.pref()" (valueChange)="set($event)" />
      <span class="wl-caption">Match phone follows the dark mode setting on this device. This is saved per device.</span>
    </div>
  </div>`,
})
export class AppearancePage {
  readonly theme = inject(Theme);
  readonly options = [
    { value: 'dark', label: 'Dark' },
    { value: 'light', label: 'Light' },
    { value: 'system', label: 'Match phone' },
  ];

  set(v: string): void {
    this.theme.pref.set(v as ThemePref);
  }
}
