/**
 * Money rules (SRS D11, NFR-LOC-1).
 *
 * Every amount is a whole number of poisha (1 taka = 100 poisha), held in a
 * JavaScript number that must be a safe integer. Never do arithmetic on taka
 * as floats anywhere else in the codebase: parse with `parseTaka`, compute in
 * poisha, format with `formatTaka`.
 */

export type Poisha = number;

export const TAKA = '৳';
export const THIN_SPACE = '\u2009';
export const MINUS = '−';

const groupInt = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });

export function assertPoisha(value: number): Poisha {
  if (!Number.isSafeInteger(value)) {
    throw new RangeError(`Not a whole poisha amount: ${value}`);
  }
  return value;
}

/**
 * Parse what a person typed ("1,25,000.50", "125000.5", "৳ 320", "−50") into
 * poisha. Returns null when the text is not a valid amount. More than two
 * decimals is rejected rather than silently rounded.
 */
export function parseTaka(input: string | number | null | undefined): Poisha | null {
  if (input === null || input === undefined) return null;
  let s = String(input).trim();
  if (!s) return null;
  s = s.replace(/[৳\s\u2009,]/g, '').replace(/−/g, '-');
  const m = /^(-)?(\d+)(?:\.(\d{0,2}))?$/.exec(s);
  if (!m) return null;
  const sign = m[1] ? -1 : 1;
  const whole = Number(m[2]);
  const frac = Number((m[3] ?? '').padEnd(2, '0') || '0');
  const value = sign * (whole * 100 + frac);
  return Number.isSafeInteger(value) ? (value === 0 ? 0 : value) : null;
}

/** Poisha to the plain text an input field shows: 125050 → "1250.5". */
export function poishaToInput(value: Poisha): string {
  const neg = value < 0;
  const abs = Math.abs(value);
  const whole = Math.floor(abs / 100);
  const frac = abs % 100;
  const fracText = frac === 0 ? '' : '.' + String(frac).padStart(2, '0').replace(/0$/, '');
  return (neg ? '-' : '') + whole + fracText;
}

export type AmountKind = 'income' | 'expense' | 'transfer' | 'neutral';

export interface FormatOptions {
  kind?: AmountKind;
  /** Always show two decimals (used on the hero amount). */
  decimals?: boolean;
  /** Show the sign of a negative neutral amount (balances, net). Default true. */
  signed?: boolean;
}

/**
 * Format poisha for display: "৳ 1,25,000", "+ ৳ 500", "− ৳ 320.50".
 * Decimals only when they are not .00, unless `decimals` is set.
 */
export function formatTaka(value: Poisha, opts: FormatOptions = {}): string {
  const kind = opts.kind ?? 'neutral';
  const abs = Math.abs(value);
  const whole = Math.floor(abs / 100);
  const frac = abs % 100;
  let body = groupInt.format(whole);
  if (opts.decimals || frac !== 0) body += '.' + String(frac).padStart(2, '0');
  const text = TAKA + THIN_SPACE + body;
  if (kind === 'income') return '+' + THIN_SPACE + text;
  if (kind === 'expense') return MINUS + THIN_SPACE + text;
  if (kind === 'neutral' && value < 0 && opts.signed !== false) return MINUS + THIN_SPACE + text;
  return text;
}

/** Short axis label: 1,25,000 taka → "1.3L", 12,000 → "12k". */
export function formatShort(value: Poisha): string {
  const taka = Math.abs(value) / 100;
  if (taka >= 100000) return (Math.round(taka / 10000) / 10).toString().replace(/\.0$/, '') + 'L';
  if (taka >= 1000) return Math.round(taka / 1000) + 'k';
  return String(Math.round(taka));
}

/**
 * Multiply a quantity (may have decimals, e.g. 1.5 kg) by a unit price in
 * poisha, rounding half away from zero to whole poisha. The quantity is
 * scaled to an integer first so no float error reaches the result.
 */
export function multiplyQuantity(quantity: number | string, unitPrice: Poisha): Poisha {
  const q = String(quantity).trim();
  const m = /^(\d+)(?:\.(\d{1,3}))?$/.exec(q);
  if (!m) throw new RangeError(`Bad quantity: ${quantity}`);
  const decimals = (m[2] ?? '').length;
  const scale = 10 ** decimals;
  const qInt = Number(m[1]) * scale + Number(m[2] ?? 0);
  const raw = qInt * unitPrice; // exact integer while it stays safe
  if (!Number.isSafeInteger(raw)) throw new RangeError('Amount too large');
  const sign = raw < 0 ? -1 : 1;
  const absRaw = Math.abs(raw);
  const result = Math.floor(absRaw / scale) + (absRaw % scale >= scale / 2 ? 1 : 0);
  return sign * result;
}

export function sumPoisha(values: readonly Poisha[]): Poisha {
  let total = 0;
  for (const v of values) total += v;
  return assertPoisha(total);
}

/** Percentage as a whole number, rounding half up; 0 when the base is 0. */
export function percent(part: Poisha, whole: Poisha): number {
  if (whole === 0) return 0;
  return Math.round((part / whole) * 100);
}
