import type { CycleLog } from '@/types/models';
import { daysBetween, fromISODate } from '@/lib/dates';

/** The app accepts periods of 1–15 days (a data-entry range, not a clinical one). */
export const MIN_PERIOD_DAYS = 1;
export const MAX_PERIOD_DAYS = 15;

/** The onboarding default, used when a stored length is known to be broken. */
export const DEFAULT_PERIOD_DAYS = 5;

/**
 * A marked period counts only when she marked a real end day AFTER the start.
 * start == end is what the edit calendar used to save when she tapped only
 * the start day — it means "end not marked", not "a 1-day period".
 */
function isMarkedRange(l: Pick<CycleLog, 'startDate' | 'endDate'>): boolean {
  return !!l.startDate && !!l.endDate && l.endDate > l.startDate;
}

/**
 * Typical period length from the periods she has actually marked (start and
 * end), averaging the latest three. Falls back to `fallback` — her onboarding
 * answer — when no period has a real end date yet.
 */
export function periodLengthFromLogs(logs: CycleLog[], fallback: number): number {
  const lengths = [...logs]
    .filter(isMarkedRange)
    .sort((a, b) => (a.startDate < b.startDate ? 1 : -1))
    .slice(0, 3)
    .map((l) => daysBetween(fromISODate(l.startDate), fromISODate(l.endDate as string)) + 1)
    .filter((n) => n >= 1 && n <= 20);
  if (lengths.length === 0) return fallback;
  const avg = Math.round(lengths.reduce((a, b) => a + b, 0) / lengths.length);
  return Math.max(MIN_PERIOD_DAYS, Math.min(avg, MAX_PERIOD_DAYS));
}

/**
 * Repairs a period length damaged by the old edit calendar: every "tap only
 * the start day" save was learned as a 1-day period and overwrote her answer
 * (client, Dec 2026: she chose 5 days, the app used 1, so day 4 showed
 * Follicular and the calendar showed "Menstrual 11–11 Jan").
 * Real marked ranges win; otherwise a stored 1 is treated as broken.
 */
export function healedPeriodLength(stored: number | null | undefined, logs: CycleLog[]): number {
  // Only a broken value is touched: a length she set herself (onboarding or
  // settings) is never re-learned behind her back on app start.
  if (stored && stored > 1) return stored;
  const fromLogs = periodLengthFromLogs(logs, 0);
  return fromLogs > 0 ? fromLogs : DEFAULT_PERIOD_DAYS;
}
