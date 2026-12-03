/**
 * Date rules (SRS D17, D30, D35).
 *
 * The household lives in Asia/Dhaka, which is UTC+06:00 all year (no daylight
 * saving), so local dates are computed with a fixed offset. A "local date" is
 * an ISO string YYYY-MM-DD. Periods are half-open: [start, end).
 */

export type LocalDate = string;

export const DHAKA_OFFSET_MINUTES = 6 * 60;
const DAY_MS = 86_400_000;

/** Weekday numbers as in Date.getUTCDay(): 0 = Sunday … 6 = Saturday. */
export const SATURDAY = 6;

export function toLocalDate(instant: Date | string | number): LocalDate {
  const t = new Date(instant).getTime() + DHAKA_OFFSET_MINUTES * 60_000;
  return new Date(t).toISOString().slice(0, 10);
}

export function todayLocal(now: Date = new Date()): LocalDate {
  return toLocalDate(now);
}

/** Start of a local date as an instant (midnight in Dhaka). */
export function localDateStart(date: LocalDate): Date {
  return new Date(Date.parse(date + 'T00:00:00.000Z') - DHAKA_OFFSET_MINUTES * 60_000);
}

export function isLocalDate(value: unknown): value is LocalDate {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(value + 'T00:00:00Z');
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

function parts(date: LocalDate): [number, number, number] {
  const [y, m, d] = date.split('-').map(Number);
  return [y, m, d];
}

function fmt(y: number, m: number, d: number): LocalDate {
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.toISOString().slice(0, 10);
}

export function addDays(date: LocalDate, days: number): LocalDate {
  return new Date(Date.parse(date + 'T00:00:00Z') + days * DAY_MS).toISOString().slice(0, 10);
}

export function daysBetween(from: LocalDate, to: LocalDate): number {
  return Math.round((Date.parse(to + 'T00:00:00Z') - Date.parse(from + 'T00:00:00Z')) / DAY_MS);
}

export function weekday(date: LocalDate): number {
  return new Date(date + 'T00:00:00Z').getUTCDay();
}

function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** The start day clamped to the month length: start day 31 in February → 28/29. */
function startInMonth(y: number, m: number, startDay: number): LocalDate {
  return fmt(y, m, Math.min(startDay, daysInMonth(y, m)));
}

export interface Period {
  start: LocalDate;
  /** Exclusive. */
  end: LocalDate;
}

/**
 * The budget month containing `date` for a household whose month starts on
 * `startDay` (1–31). With startDay 25, 2027-02-10 is in [2027-01-25, 2027-02-25).
 */
export function monthPeriod(date: LocalDate, startDay = 1): Period {
  if (startDay < 1 || startDay > 31) throw new RangeError('startDay must be 1–31');
  const [y, m] = parts(date);
  const thisStart = startInMonth(y, m, startDay);
  if (date >= thisStart) {
    const [ny, nm] = m === 12 ? [y + 1, 1] : [y, m + 1];
    return { start: thisStart, end: startInMonth(ny, nm, startDay) };
  }
  const [py, pm] = m === 1 ? [y - 1, 12] : [y, m - 1];
  return { start: startInMonth(py, pm, startDay), end: thisStart };
}

/** Shift a month period by n months (n may be negative). */
export function shiftMonth(period: Period, n: number, startDay = 1): Period {
  let p = period;
  if (n > 0) for (let i = 0; i < n; i++) p = monthPeriod(p.end, startDay);
  if (n < 0) for (let i = 0; i < -n; i++) p = monthPeriod(addDays(p.start, -1), startDay);
  return p;
}

/** Week containing `date`; weeks start on Saturday by default (D17). */
export function weekPeriod(date: LocalDate, weekStart = SATURDAY): Period {
  const back = (weekday(date) - weekStart + 7) % 7;
  const start = addDays(date, -back);
  return { start, end: addDays(start, 7) };
}

export function inPeriod(date: LocalDate, p: Period): boolean {
  return date >= p.start && date < p.end;
}

/** Days left in the period counting today: on the last day this is 1. */
export function daysLeft(today: LocalDate, p: Period): number {
  return Math.max(0, daysBetween(today, p.end));
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const MON = MONTHS.map((m) => m.slice(0, 3));
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function monthName(m: number, short = false): string {
  return (short ? MON : MONTHS)[m - 1];
}

/** "3 Dec", or "3 Dec 2025" when not in `currentYear`. */
export function formatDay(date: LocalDate, currentYear?: number): string {
  const [y, m, d] = parts(date);
  return `${d} ${MON[m - 1]}${currentYear !== undefined && y !== currentYear ? ' ' + y : ''}`;
}

/** "Today", "Yesterday", "Monday 1 Dec". */
export function formatRelativeDay(date: LocalDate, today: LocalDate): string {
  const diff = daysBetween(date, today);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  return `${DAYS[weekday(date)]} ${formatDay(date, Number(today.slice(0, 4)))}`;
}

/** Label for a month period: "December 2026", or "25 Nov – 24 Dec" for shifted months. */
export function formatPeriod(p: Period): string {
  const [y, m, d] = parts(p.start);
  if (d === 1 && p.end === fmt(m === 12 ? y + 1 : y, m === 12 ? 1 : m + 1, 1)) return `${MONTHS[m - 1]} ${y}`;
  return `${formatDay(p.start)} – ${formatDay(addDays(p.end, -1))}`;
}

/** Local time "7:05 pm" in Dhaka for an instant. */
export function formatTime(instant: Date | string): string {
  const t = new Date(new Date(instant).getTime() + DHAKA_OFFSET_MINUTES * 60_000);
  let h = t.getUTCHours();
  const min = String(t.getUTCMinutes()).padStart(2, '0');
  const ampm = h >= 12 ? 'pm' : 'am';
  h = h % 12 || 12;
  return `${h}:${min} ${ampm}`;
}

/** Combine a local date with the current local time of day into an instant. */
export function instantFor(date: LocalDate, now: Date = new Date()): Date {
  const today = toLocalDate(now);
  if (date === today) return now;
  // Other days: keep the time of day, so ordering within the day stays natural.
  const msIntoDay = (now.getTime() + DHAKA_OFFSET_MINUTES * 60_000) % DAY_MS;
  return new Date(localDateStart(date).getTime() + msIntoDay);
}
