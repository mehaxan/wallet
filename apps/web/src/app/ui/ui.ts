/**
 * Angular versions of the design-system components (design/system). Markup
 * and class names match the React reference so wallet.css styles them.
 */
import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, ElementRef, HostListener, inject, input, model, output, Pipe, type PipeTransform, signal, viewChild } from '@angular/core';
import { DomSanitizer, type SafeHtml } from '@angular/platform-browser';
import { Nav } from '../core/nav';
import { formatTaka, type AmountKind } from '@wallet/shared';
import { ICON_PATHS } from './icon-paths';

const EXTRA_PATHS: Record<string, string> = {
  eye: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6a3 3 0 1 0 0-6z',
  refresh: 'M20 11a8 8 0 0 0-14.9-4M4 4v4h4M4 13a8 8 0 0 0 14.9 4M20 20v-4h-4',
  logout: 'M15 4h4a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-4M10 17l5-5-5-5M15 12H3',
  shield: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z',
  alert: 'M12 3l10 18H2zM12 10v4M12 17.5h.01',
  info: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18zM12 11v6M12 7.5h.01',
  repeat: 'M17 2l4 4-4 4M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4M21 13v2a3 3 0 0 1-3 3H3',
  filter: 'M3 5h18l-7 8v6l-4 2v-8z',
  moon: 'M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z',
  key: 'M14 10a4 4 0 1 0-1 2.6L21 21M17 17l2-2M19 19l2-2',
  link: 'M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1',
  transfer: 'M4 8h14l-3-3M20 16H6l3 3',
  arrowUp: 'M12 19V5M6 11l6-6 6 6',
  arrowDown: 'M12 5v14M6 13l6 6 6-6',
  cloud: 'M7 18a5 5 0 1 1 1-9.9A6 6 0 0 1 19.5 10 4 4 0 0 1 18 18z',
  offline: 'M3 3l18 18M7 18a5 5 0 0 1-1.5-9.7M10 6.3A6 6 0 0 1 19.5 10 4 4 0 0 1 20 17.5',
  device: 'M4 5h16v11H4zM2 19h20',
  family: 'M9 11a4 4 0 1 0 0-8a4 4 0 1 0 0 8zM2 21a7 7 0 0 1 14 0M16 3.5a4 4 0 0 1 0 7.5M22 21a7 7 0 0 0-4-6.3',
  home2: 'M3 11l9-7 9 7v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z',
  personal: 'M12 11a4 4 0 1 0 0-8a4 4 0 1 0 0 8zM4 21a8 8 0 0 1 16 0',
  card: 'M3 6h18v12H3zM3 10h18M7 15h3',
  savings: 'M5 11a7 6 0 0 1 13-2h2v4l-2 1v3h-3v-2H9v2H6v-3a6 6 0 0 1-1-3zM15 10h.01',
  income: 'M12 19V5M6 11l6-6 6 6',
  other: 'M5 12h.01M12 12h.01M19 12h.01',
  question: 'M9 9a3 3 0 1 1 4 2.8c-.6.3-1 .9-1 1.6V14M12 17.5h.01',
  briefcase: 'M3 8h18v12H3zM8 8V5h8v3M3 13h18',
  coffee: 'M4 9h13v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5zM17 10h1.5a2.5 2.5 0 0 1 0 5H17M8 3v3M12 3v3',
  percent: 'M19 5L5 19M7 5a2 2 0 1 0 0 4a2 2 0 1 0 0-4zM17 15a2 2 0 1 0 0 4a2 2 0 1 0 0-4z',
  piggy: 'M5 11a7 6 0 0 1 13-2h2v4l-2 1v3h-3v-2H9v2H6v-3a6 6 0 0 1-1-3zM15 10h.01M10 6.5a3 3 0 0 1 3-1.5',
  shirt: 'M8 3l-5 3 2 4 2-1v12h10V9l2 1 2-4-5-3a4 4 0 0 1-8 0z',
  sparkles: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z',
};

export const ALL_ICONS: Record<string, string> = { ...ICON_PATHS, ...EXTRA_PATHS };

@Component({
  selector: 'wl-icon',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { style: 'display: contents' },
  template: `<svg [attr.width]="size()" [attr.height]="size()" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    [attr.stroke-width]="name() === 'more' ? 3 : 1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" [attr.class]="cls() || null"><path [attr.d]="d()" /></svg>`,
})
export class WlIcon {
  readonly name = input.required<string>();
  readonly size = input(20);
  readonly cls = input('');
  readonly d = computed(() => ALL_ICONS[this.name()] ?? ALL_ICONS['tag']);
}

@Pipe({ name: 'taka' })
export class TakaPipe implements PipeTransform {
  transform(value: number | null | undefined, kind: AmountKind = 'neutral', decimals?: boolean): string {
    return formatTaka(value ?? 0, { kind, decimals });
  }
}

@Component({
  selector: 'wl-amount',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { style: 'display: contents' },
  template: `<span class="wl-amount" [class]="cls()">{{ text() }}</span>`,
})
export class WlAmount {
  readonly value = input.required<number>();
  readonly kind = input<AmountKind>('neutral');
  readonly size = input<'md' | 'lg' | 'hero'>('md');
  readonly colored = input(true);
  readonly decimals = input<boolean | undefined>(undefined);
  readonly cls = computed(() => `wl-amount wl-amount-${this.size()}${this.colored() && this.kind() !== 'neutral' ? ' wl-amount-' + this.kind() : ''}`);
  readonly text = computed(() => formatTaka(this.value(), { kind: this.kind(), decimals: this.decimals() ?? this.size() === 'hero' }));
}

@Component({
  selector: 'wl-appbar',
  imports: [WlIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<header class="wl-appbar">
    @if (back()) {
      <button type="button" class="wl-iconbtn" aria-label="Back" (click)="goBack()"><wl-icon name="back" [size]="22" /></button>
    }
    <div class="wl-appbar-text">
      <h1 class="wl-appbar-title">{{ title() }}</h1>
      @if (subtitle()) {
        <div class="wl-appbar-sub">{{ subtitle() }}</div>
      }
    </div>
    <div class="wl-appbar-actions"><ng-content /></div>
  </header>`,
})
export class WlAppBar {
  private readonly nav = inject(Nav);
  readonly title = input.required<string>();
  readonly subtitle = input<string | null | undefined>(null);
  readonly back = input(false);
  /** Where Back goes when the screen was opened directly. */
  readonly fallback = input('/');
  readonly backed = output<void>();

  goBack(): void {
    this.nav.back(this.fallback());
    this.backed.emit();
  }
}

@Component({
  selector: 'wl-sheet',
  imports: [WlIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `@if (open()) {
    <div class="wl-sheet-wrap">
      <button type="button" class="wl-scrim" tabindex="-1" aria-label="Close" (click)="closed.emit()"></button>
      <section class="wl-sheet" role="dialog" aria-modal="true" [attr.aria-label]="title()">
        <div class="wl-sheet-handle" aria-hidden="true"></div>
        <div class="wl-sheet-head">
          <h2 class="wl-sheet-title">{{ title() }}</h2>
          <button type="button" class="wl-iconbtn" aria-label="Close" (click)="closed.emit()"><wl-icon name="close" /></button>
        </div>
        <div class="wl-sheet-body"><ng-content /></div>
        <div class="wl-sheet-foot" [hidden]="!footer()"><ng-content select="[foot]" /></div>
      </section>
    </div>
  }`,
})
export class WlSheet {
  readonly open = input(true);
  readonly title = input.required<string>();
  readonly footer = input(true);
  readonly closed = output<void>();

  @HostListener('document:keydown.escape')
  esc(): void {
    if (this.open()) this.closed.emit();
  }
}

@Component({
  selector: 'wl-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `@if (open()) {
    <div class="wl-dialog-wrap">
      <div class="wl-scrim"></div>
      <div class="wl-dialog" role="alertdialog" [attr.aria-label]="title()">
        <h2 class="wl-dialog-title">{{ title() }}</h2>
        <div class="wl-dialog-body"><ng-content /></div>
        <div class="wl-dialog-actions">
          <button type="button" class="wl-btn" (click)="cancelled.emit()">{{ cancelLabel() }}</button>
          <button type="button" class="wl-btn" [class.wl-btn-danger]="destructive()" [class.wl-btn-primary]="!destructive()" [disabled]="busy()" (click)="confirmed.emit()">{{ confirmLabel() }}</button>
        </div>
      </div>
    </div>
  }`,
})
export class WlDialog {
  readonly open = input(true);
  readonly title = input.required<string>();
  readonly confirmLabel = input('OK');
  readonly cancelLabel = input('Cancel');
  readonly destructive = input(false);
  readonly busy = input(false);
  readonly confirmed = output<void>();
  readonly cancelled = output<void>();
}

@Component({
  selector: 'wl-empty',
  imports: [WlIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div class="wl-empty">
    <div class="wl-empty-disc"><wl-icon [name]="icon()" [size]="28" /></div>
    <h2 class="wl-empty-title">{{ title() }}</h2>
    @if (body()) {
      <p class="wl-empty-body">{{ body() }}</p>
    }
    <ng-content />
  </div>`,
})
export class WlEmpty {
  readonly icon = input('wallet');
  readonly title = input.required<string>();
  readonly body = input<string | null>(null);
}

@Component({
  selector: 'wl-banner',
  imports: [WlIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div class="wl-banner" [class]="'wl-banner is-' + tone()" [attr.role]="tone() === 'danger' ? 'alert' : 'status'">
    <span class="wl-banner-icon"><wl-icon [name]="icon()" /></span>
    <div class="wl-banner-main">
      @if (title()) {
        <div class="wl-banner-title">{{ title() }}</div>
      }
      <div class="wl-banner-body"><ng-content /></div>
    </div>
    <ng-content select="[action]" />
  </div>`,
})
export class WlBanner {
  readonly tone = input<'info' | 'success' | 'warning' | 'danger' | 'neutral'>('info');
  readonly icon = input('info');
  readonly title = input<string | null>(null);
}

@Component({
  selector: 'wl-switch',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { style: 'display: contents' },
  template: `<button type="button" role="switch" class="wl-switch" [class.is-on]="checked()" [attr.aria-checked]="checked()" [attr.aria-label]="label()" [disabled]="disabled()" (click)="checked.set(!checked()); toggled.emit(checked())"><span class="wl-switch-knob"></span></button>`,
})
export class WlSwitch {
  readonly checked = model(false);
  readonly label = input('');
  readonly disabled = input(false);
  readonly toggled = output<boolean>();
}

@Component({
  selector: 'wl-otp',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<label class="wl-otp">
    <span class="wl-otp-label">{{ label() }}</span>
    <span class="wl-otp-cells">
      @for (i of cells; track i) {
        <span class="wl-otp-cell" [class.is-next]="i === value().length" [class.is-error]="!!error()">{{ value()[i] || '' }}</span>
      }
      <input #inp class="wl-otp-input" inputmode="numeric" autocomplete="one-time-code" maxlength="6" [value]="value()" [attr.aria-invalid]="!!error()" (input)="onInput(inp.value)" />
    </span>
    @if (error()) {
      <span class="wl-field-help wl-otp-error">{{ error() }}</span>
    } @else if (help()) {
      <span class="wl-field-help">{{ help() }}</span>
    }
  </label>`,
})
export class WlOtp {
  readonly label = input('6-digit code');
  readonly error = input<string | null>(null);
  readonly help = input<string | null>(null);
  readonly value = model('');
  readonly complete = output<string>();
  readonly cells = [0, 1, 2, 3, 4, 5];
  private readonly inp = viewChild<ElementRef<HTMLInputElement>>('inp');

  onInput(v: string): void {
    const x = v.replace(/\D/g, '').slice(0, 6);
    this.value.set(x);
    const el = this.inp()?.nativeElement;
    if (el && el.value !== x) el.value = x;
    if (x.length === 6) this.complete.emit(x);
  }

  focus(): void {
    this.inp()?.nativeElement.focus();
  }
}

export interface SegOption<T extends string = string> {
  value: T;
  label: string;
  tone?: string;
}

@Component({
  selector: 'wl-seg',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div class="wl-seg" role="group" [attr.aria-label]="label()">
    @for (o of options(); track o.value) {
      <button type="button" [class]="o.tone ?? ''" [attr.aria-pressed]="value() === o.value" (click)="value.set(o.value)">{{ o.label }}</button>
    }
  </div>`,
})
export class WlSeg {
  readonly options = input.required<SegOption[]>();
  readonly value = model<string>('');
  readonly label = input('');
}

@Component({
  selector: 'wl-chips',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div class="wl-choices">
    @if (label()) {
      <span class="wl-choices-label">{{ label() }}</span>
    }
    <div class="wl-choices-row" role="group" [attr.aria-label]="label()">
      @for (o of options(); track o.value) {
        <button type="button" class="wl-choice" [class.is-on]="value() === o.value" [attr.aria-pressed]="value() === o.value" (click)="value.set(value() === o.value && clearable() ? null : o.value)">{{ o.label }}</button>
      }
    </div>
  </div>`,
})
export class WlChips {
  readonly options = input.required<{ value: string; label: string }[]>();
  readonly value = model<string | null>(null);
  readonly label = input('');
  readonly clearable = input(true);
}

@Component({
  selector: 'wl-budget-bar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TakaPipe],
  template: `<div class="wl-budget" [class.wl-budget-warning]="state() === 'warning'" [class.wl-budget-over]="state() === 'over'">
    <div class="wl-budget-head">
      <span class="wl-budget-name">{{ name() }}</span>
      <span class="wl-amount wl-amount-md">{{ spent() | taka }} <span class="wl-field-help">of {{ limit() | taka }}</span></span>
    </div>
    <div class="wl-budget-track" role="progressbar" [attr.aria-valuenow]="pct()" aria-valuemin="0" aria-valuemax="100" [attr.aria-label]="name()"><div class="wl-budget-fill" [style.width.%]="Math.min(pct(), 100)"></div></div>
    <div class="wl-budget-foot">
      <span class="wl-chip" [class.wl-chip-brand]="state() === 'ok'" [class.wl-chip-warning]="state() === 'warning'" [class.wl-chip-danger]="state() === 'over'">{{ stateLabel() }}</span>
      <span>{{ left() >= 0 ? (left() | taka) + ' left' : (-left() | taka) + ' over' }}</span>
    </div>
  </div>`,
})
export class WlBudgetBar {
  readonly name = input.required<string>();
  readonly spent = input.required<number>();
  readonly limit = input.required<number>();
  readonly Math = Math;
  readonly pct = computed(() => (this.limit() ? Math.round((this.spent() / this.limit()) * 100) : 0));
  readonly state = computed(() => (this.pct() > 100 ? 'over' : this.pct() >= 80 ? 'warning' : 'ok'));
  readonly stateLabel = computed(() => ({ ok: 'On track', warning: 'Near limit', over: 'Over' })[this.state()]);
  readonly left = computed(() => this.limit() - this.spent());
}

@Component({
  selector: 'wl-steps',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div class="wl-steps">
    <span class="wl-steps-text">Step {{ step() }} of {{ total() }}</span>
    <div class="wl-steps-bars">@for (i of bars(); track i) {<span class="wl-steps-bar" [class.is-done]="i <= step()"></span>}</div>
  </div>`,
})
export class WlSteps {
  readonly step = input.required<number>();
  readonly total = input.required<number>();
  readonly bars = computed(() => Array.from({ length: this.total() }, (_, i) => i + 1));
}

@Component({
  selector: 'wl-menu-row',
  imports: [WlIcon, NgTemplateOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { style: 'display: contents' },
  template: `<ng-template #kids>
      @if (icon()) {
        <span class="wl-menu-icon"><wl-icon [name]="icon()!" /></span>
      }
      <span class="wl-menu-main">
        <span class="wl-menu-title">{{ title() }}</span>
        @if (subtitle()) {
          <span class="wl-menu-sub">{{ subtitle() }}</span>
        }
      </span>
      @if (later()) {
        <span class="wl-chip">Later</span>
      } @else {
        <ng-content />
        @if (chevron()) {
          <wl-icon name="chevronRight" cls="wl-menu-chev" />
        }
      }
    </ng-template>
    <button type="button" class="wl-menu" [class.is-disabled]="later()" [disabled]="later()" (click)="pressed.emit()"><ng-container *ngTemplateOutlet="kids" /></button>`,
})
export class WlMenuRow {
  readonly icon = input<string | null>(null);
  readonly title = input.required<string>();
  readonly subtitle = input<string | null | undefined>(null);
  readonly later = input(false);
  readonly chevron = input(true);
  readonly pressed = output<void>();
}

/** A combobox with search and "Create …" (design: Select). */
@Component({
  selector: 'wl-select',
  imports: [WlIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div class="wl-select" [class.is-open]="open()">
    <span class="wl-select-label">{{ label() }}</span>
    <button type="button" class="wl-select-box" [attr.aria-expanded]="open()" (click)="toggle()">
      <span class="wl-select-value" [class.is-empty]="!selected()">{{ selected()?.label ?? placeholder() }}</span>
      <wl-icon name="chevronRight" cls="wl-select-chev" />
    </button>
    @if (open()) {
      <div class="wl-select-pop">
        <input #q class="wl-select-search" [placeholder]="'Search ' + label().toLowerCase()" [value]="query()" (input)="query.set(q.value)" (keydown.enter)="enter()" (keydown.escape)="open.set(false)" />
        <div class="wl-select-list" role="listbox">
          @if (clearable() && value()) {
            <button type="button" class="wl-select-opt" (click)="pick(null)"><span class="wl-select-opt-main">None</span></button>
          }
          @for (o of filtered(); track o.value) {
            <button type="button" role="option" class="wl-select-opt" [class.is-on]="o.value === value()" [attr.aria-selected]="o.value === value()" (click)="pick(o.value)">
              <span class="wl-select-opt-main">{{ o.label }}@if (o.meta) {<span class="wl-select-opt-meta">{{ o.meta }}</span>}</span>
              @if (o.value === value()) {<wl-icon name="check" />}
            </button>
          }
          @if (creatable() && query().trim() && !exact()) {
            <button type="button" class="wl-select-opt is-create" (click)="create()"><wl-icon name="plus" /> Create “{{ query().trim() }}”</button>
          }
        </div>
      </div>
    }
  </div>`,
})
export class WlSelect {
  readonly label = input.required<string>();
  readonly options = input.required<{ value: string; label: string; meta?: string }[]>();
  readonly value = model<string | null>(null);
  readonly placeholder = input('Choose');
  readonly creatable = input(false);
  readonly clearable = input(true);
  readonly created = output<string>();
  readonly open = signal(false);
  readonly query = signal('');
  private readonly host = inject(ElementRef<HTMLElement>);
  readonly selected = computed(() => this.options().find((o) => o.value === this.value()) ?? null);
  readonly filtered = computed(() => {
    const q = this.query().trim().toLowerCase();
    return q ? this.options().filter((o) => o.label.toLowerCase().includes(q)) : this.options();
  });
  readonly exact = computed(() => this.options().some((o) => o.label.toLowerCase() === this.query().trim().toLowerCase()));

  toggle(): void {
    this.open.update((o) => !o);
    this.query.set('');
    if (this.open()) setTimeout(() => this.host.nativeElement.querySelector('input')?.focus());
  }

  pick(v: string | null): void {
    this.value.set(v);
    this.open.set(false);
  }

  enter(): void {
    const f = this.filtered();
    if (f.length === 1) this.pick(f[0].value);
    else if (this.creatable() && this.query().trim() && !this.exact()) this.create();
  }

  create(): void {
    this.created.emit(this.query().trim());
    this.open.set(false);
  }

  @HostListener('document:click', ['$event'])
  outside(e: Event): void {
    if (this.open() && !this.host.nativeElement.contains(e.target as Node)) this.open.set(false);
  }
}

/** Trusted static SVG markup from our own server (QR codes). */
@Pipe({ name: 'trustSvg' })
export class TrustSvgPipe implements PipeTransform {
  private readonly s = inject(DomSanitizer);
  transform(svg: string | null | undefined): SafeHtml {
    return this.s.bypassSecurityTrustHtml(svg ?? '');
  }
}

export const UI = [WlIcon, TakaPipe, WlAmount, WlAppBar, WlSheet, WlDialog, WlEmpty, WlBanner, WlSwitch, WlOtp, WlSeg, WlChips, WlBudgetBar, WlSteps, WlMenuRow, WlSelect, TrustSvgPipe] as const;
