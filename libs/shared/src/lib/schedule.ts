/**
 * Recurring template schedules (FR-TPL-3): which dates are due.
 */
import { addDays, daysBetween, weekday, type LocalDate } from './dates';
import type { Schedule } from './types';

function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** Does the schedule fall on this date? */
export function occursOn(s: Schedule, date: LocalDate): boolean {
  if (date < s.startDate) return false;
  if (s.freq === 'weekly') return weekday(date) === s.weekday;
  if (s.freq === 'monthly') {
    const [y, m, d] = date.split('-').map(Number);
    // Day 31 (or 29/30) means the last day of shorter months.
    return d === Math.min(s.day ?? 1, daysInMonth(y, m));
  }
  const n = s.everyDays ?? 1;
  return daysBetween(s.startDate, date) % n === 0;
}

/** Dates in [from, to] (inclusive) when the schedule occurs. At most `limit`. */
export function occurrences(s: Schedule, from: LocalDate, to: LocalDate, limit = 400): LocalDate[] {
  const out: LocalDate[] = [];
  let d = from < s.startDate ? s.startDate : from;
  while (d <= to && out.length < limit) {
    if (occursOn(s, d)) out.push(d);
    d = addDays(d, 1);
  }
  return out;
}

/** Occurrences not yet handled up to today. Never looks back more than 60 days. */
export function dueDates(s: Schedule, handledThrough: LocalDate | null, today: LocalDate): LocalDate[] {
  const earliest = addDays(today, -60);
  let from = handledThrough ? addDays(handledThrough, 1) : s.startDate;
  if (from < earliest) from = earliest;
  return occurrences(s, from, today);
}

/** The next occurrence after `after` (exclusive), within a year. */
export function nextOccurrence(s: Schedule, after: LocalDate): LocalDate | null {
  return occurrences(s, addDays(after, 1), addDays(after, 366), 1)[0] ?? null;
}

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function ordinal(n: number): string {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

export function describeSchedule(s: Schedule): string {
  if (s.freq === 'weekly') return `Every ${WEEKDAYS[s.weekday ?? 0]}`;
  if (s.freq === 'monthly') return (s.day ?? 1) >= 31 ? 'Last day of every month' : `Every month on the ${ordinal(s.day ?? 1)}`;
  return s.everyDays === 1 ? 'Every day' : `Every ${s.everyDays} days`;
}
