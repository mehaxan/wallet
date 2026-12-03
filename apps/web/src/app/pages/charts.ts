/**
 * Small SVG charts in the design-system style (design: BarChart, PriceChart).
 * Each chart is role="img" with a text summary; pages also show the numbers in a table.
 */
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { formatShort } from '@wallet/shared';

export interface ChartPoint {
  label: string;
  value: number;
  /** Bars only: draw this one in the danger colour (over budget). */
  over?: boolean;
}

const W = 320;
const H = 160;
const PAD_TOP = 18;
const PAD_BOTTOM = 22;
const PAD_X = 8;

@Component({
  selector: 'wl-bar-chart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<svg class="wl-bars" [attr.viewBox]="'0 0 ' + w + ' ' + h" role="img" [attr.aria-label]="summary()">
    <line class="wl-chart-grid" [attr.x1]="0" [attr.x2]="w" [attr.y1]="base" [attr.y2]="base" />
    @if (avgY() !== null) {
      <line class="wl-chart-avg" [attr.x1]="0" [attr.x2]="w" [attr.y1]="avgY()" [attr.y2]="avgY()" />
    }
    @for (b of bars(); track b.i) {
      <rect class="wl-bar" [class.is-last]="b.last" [class.is-over]="b.over" [attr.x]="b.x" [attr.y]="b.y" [attr.width]="b.width" [attr.height]="b.height" rx="3" />
      @if (showValues()) {
        <text class="wl-bar-value" [attr.x]="b.x + b.width / 2" [attr.y]="b.y - 4" text-anchor="middle">{{ b.short }}</text>
      }
      <text class="wl-chart-axis" [class.is-last]="b.last" [attr.x]="b.x + b.width / 2" [attr.y]="h - 6" text-anchor="middle">{{ b.label }}</text>
    }
  </svg>`,
})
export class WlBarChart {
  readonly points = input.required<ChartPoint[]>();
  readonly label = input('Chart');
  readonly showAverage = input(false);
  readonly showValues = input(true);
  readonly w = W;
  readonly h = H;
  readonly base = H - PAD_BOTTOM;

  private readonly max = computed(() => Math.max(1, ...this.points().map((p) => p.value)));

  readonly bars = computed(() => {
    const pts = this.points();
    const slot = (W - PAD_X * 2) / Math.max(1, pts.length);
    const width = Math.max(4, Math.min(36, slot * 0.6));
    const span = this.base - PAD_TOP;
    return pts.map((p, i) => {
      const height = Math.max(p.value > 0 ? 2 : 0, (p.value / this.max()) * span);
      return { i, x: PAD_X + slot * i + (slot - width) / 2, y: this.base - height, width, height, label: p.label, short: p.value ? formatShort(p.value) : '', last: i === pts.length - 1, over: !!p.over };
    });
  });

  readonly avgY = computed(() => {
    if (!this.showAverage() || !this.points().length) return null;
    const avg = this.points().reduce((s, p) => s + p.value, 0) / this.points().length;
    return this.base - (avg / this.max()) * (this.base - PAD_TOP);
  });

  readonly summary = computed(() => `${this.label()}: ` + this.points().map((p) => `${p.label} ${formatShort(p.value)}`).join(', '));
}

@Component({
  selector: 'wl-line-chart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<svg class="wl-chart" [attr.viewBox]="'0 0 ' + w + ' ' + h" role="img" [attr.aria-label]="summary()">
    @for (g of grid(); track g.y) {
      <line class="wl-chart-grid" [attr.x1]="0" [attr.x2]="w" [attr.y1]="g.y" [attr.y2]="g.y" />
      <text class="wl-chart-axis" [attr.x]="w - 2" [attr.y]="g.y - 3" text-anchor="end">{{ g.label }}</text>
    }
    @if (path()) {
      <path class="wl-chart-line" [attr.d]="path()" />
    }
    @for (p of dots(); track p.i) {
      @if (p.last) {
        <circle class="wl-chart-last" [class.up]="trend() === 'up'" [class.down]="trend() === 'down'" [attr.cx]="p.x" [attr.cy]="p.y" r="5" />
      } @else {
        <circle class="wl-chart-dot" [attr.cx]="p.x" [attr.cy]="p.y" r="2.5" />
      }
      @if (p.showLabel) {
        <text class="wl-chart-axis" [class.is-last]="p.last" [attr.x]="p.x" [attr.y]="h - 6" text-anchor="middle">{{ p.label }}</text>
      }
    }
  </svg>`,
})
export class WlLineChart {
  readonly points = input.required<ChartPoint[]>();
  readonly label = input('Chart');
  /** For net worth, going up is good (income colour); for spending, it is not. */
  readonly upIsGood = input(true);
  readonly w = W;
  readonly h = H;

  private readonly range = computed(() => {
    const v = this.points().map((p) => p.value);
    let lo = Math.min(0, ...v);
    let hi = Math.max(1, ...v);
    if (hi === lo) hi = lo + 1;
    const pad = (hi - lo) * 0.08;
    lo = lo < 0 ? lo - pad : lo;
    hi += pad;
    return { lo, hi };
  });

  private y(v: number): number {
    const { lo, hi } = this.range();
    return PAD_TOP + (1 - (v - lo) / (hi - lo)) * (H - PAD_TOP - PAD_BOTTOM);
  }

  readonly dots = computed(() => {
    const pts = this.points();
    const step = pts.length > 1 ? (W - PAD_X * 2 - 30) / (pts.length - 1) : 0;
    const every = Math.ceil(pts.length / 6);
    return pts.map((p, i) => ({
      i, x: PAD_X + step * i + (pts.length > 1 ? 0 : (W - 30) / 2), y: this.y(p.value), label: p.label, last: i === pts.length - 1,
      showLabel: i === pts.length - 1 || (pts.length - 1 - i) % every === 0,
    }));
  });

  readonly path = computed(() => this.dots().map((d, i) => `${i ? 'L' : 'M'}${d.x.toFixed(1)},${d.y.toFixed(1)}`).join(''));

  readonly grid = computed(() => {
    const { lo, hi } = this.range();
    return [0, 0.5, 1].map((f) => {
      const v = lo + (hi - lo) * f;
      return { y: this.y(v), label: (v < 0 ? '−' : '') + formatShort(v) };
    });
  });

  readonly trend = computed(() => {
    const p = this.points();
    if (p.length < 2) return 'same';
    const d = p[p.length - 1].value - p[p.length - 2].value;
    if (d === 0) return 'same';
    const up = d > 0;
    // .up is the warning colour, .down the income colour in the design.
    return up === this.upIsGood() ? 'down' : 'up';
  });

  readonly summary = computed(() => `${this.label()}: ` + this.points().map((p) => `${p.label} ${p.value < 0 ? '−' : ''}${formatShort(p.value)}`).join(', '));
}
