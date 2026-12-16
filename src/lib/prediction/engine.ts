import { CycleLog, DateRange, Prediction, RhythmPreference } from '@/types/models';
import {
  addDaysISO,
  daysBetween,
  fromISODate,
  todayISO,
} from '@/lib/dates';
import { ovulationDayFor, phaseForDay } from './phases';

export interface PredictInput {
  /** First day of the most recent period (ISO date). */
  lastPeriodStart: string;
  avgCycleLength: number;
  avgPeriodLength: number;
  /** Optional history of past period starts to refine the cycle estimate. */
  history?: CycleLog[];
  /**
   * How she answered "How long is your usual cycle?". 'known' (or absent, for
   * accounts from before the question) = her number is used. 'varies' /
   * 'unsure' = her logged history decides once there is enough of it.
   */
  cycleLengthPreference?: RhythmPreference | null;
  /** Override "today" — primarily for deterministic tests. */
  now?: Date;
}

export interface PredictionEngine {
  predict(input: PredictInput): Prediction;
}

/**
 * Data-entry range for a cycle (first day of one period to the first day of
 * the next). Wide on purpose: 15–90 days is what the app accepts, not a claim
 * about what is medically typical.
 */
export const MIN_CYCLE = 15;
export const MAX_CYCLE = 90;
/** Period duration the app accepts (1–15 days). */
export const MIN_PERIOD = 1;
export const MAX_PERIOD = 15;
/**
 * A late period: for up to this many days past the expected start she stays in
 * late luteal of the same cycle ("period is N days late"). Beyond it we assume
 * periods simply weren't logged and roll the estimate forward (still flagged
 * overdue, so the app keeps asking her to update).
 */
export const LATE_GRACE_DAYS = 14;
/** Completed cycles used for the typical length. */
const RECENT_CYCLES = 6;

function clampCycle(value: number): number {
  if (!Number.isFinite(value)) return 28;
  return Math.round(Math.min(MAX_CYCLE, Math.max(MIN_CYCLE, value)));
}

export function clampPeriod(value: number | null | undefined): number {
  if (!value || !Number.isFinite(value)) return 5;
  return Math.round(Math.max(MIN_PERIOD, Math.min(value, MAX_PERIOD)));
}

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

export interface CycleStats {
  /** Every completed cycle, oldest first, exactly as logged (never averaged away). */
  lengths: number[];
  /** Median of the most recent completed cycles; null until there are two. */
  typical: number | null;
  min: number | null;
  max: number | null;
  /** max - min across the recent cycles. */
  spread: number;
}

/**
 * Completed cycle lengths = days between consecutive logged period starts.
 * Gaps outside the accepted range (a missed or duplicate log) are left out.
 */
export function cycleStats(history?: Pick<CycleLog, 'startDate'>[]): CycleStats {
  const starts = Array.from(new Set((history ?? []).map((c) => c.startDate).filter(Boolean))).sort();
  const lengths: number[] = [];
  for (let i = 1; i < starts.length; i++) {
    const gap = daysBetween(fromISODate(starts[i - 1]), fromISODate(starts[i]));
    if (gap >= MIN_CYCLE && gap <= MAX_CYCLE) lengths.push(gap);
  }
  const recent = lengths.slice(-RECENT_CYCLES);
  if (recent.length < 2) {
    return { lengths, typical: null, min: recent[0] ?? null, max: recent[0] ?? null, spread: 0 };
  }
  const min = Math.min(...recent);
  const max = Math.max(...recent);
  return { lengths, typical: Math.round(median(recent)), min, max, spread: max - min };
}

/**
 * Effective cycle length for estimates.
 *  - She knows her cycle ('known', or an account from before we asked): HER
 *    number is used, always. She knows her body better than old logs, which
 *    can hold test taps, late logging or a cycle that has since changed. The
 *    app only SUGGESTS her logged length (suggestedCycleLength) in settings.
 *  - She said it varies / she isn't sure: the MEDIAN of her recent completed
 *    cycles once there are two (robust to one unusual month), else the
 *    working default.
 */
export function effectiveCycleLength(
  avgCycleLength: number,
  history?: CycleLog[],
  preference?: RhythmPreference | null,
): number {
  if (preference !== 'varies' && preference !== 'unsure') return clampCycle(avgCycleLength);
  // Require at least 3 logged starts (= 2 real gaps) before trusting history.
  const stats = cycleStats(history);
  if (stats.typical !== null) return clampCycle(stats.typical);
  return clampCycle(avgCycleLength);
}

/** Days of difference before settings suggests her logged length instead. */
export const SUGGEST_DIFF_DAYS = 2;

/**
 * Her logged typical cycle when it differs from the number she set by at
 * least SUGGEST_DIFF_DAYS (null otherwise, or without 2 completed cycles).
 * Shown in settings as "Your logged periods suggest about N days — use N?".
 */
export function suggestedCycleLength(
  avgCycleLength: number,
  history?: Pick<CycleLog, 'startDate'>[],
): { days: number; min: number; max: number; count: number } | null {
  const stats = cycleStats(history);
  if (stats.typical === null) return null;
  const typical = clampCycle(stats.typical);
  if (Math.abs(typical - avgCycleLength) < SUGGEST_DIFF_DAYS) return null;
  return { days: typical, min: stats.min!, max: stats.max!, count: stats.lengths.length };
}

/**
 * Pure, on-device statistical prediction. No network, no stored predictions —
 * everything is derived from the last period start + cycle/period lengths.
 */
export class LocalStatisticalEngine implements PredictionEngine {
  predict(input: PredictInput): Prediction {
    const now = input.now ?? new Date();
    const today = todayISO(now);

    const cycleLength = effectiveCycleLength(
      input.avgCycleLength,
      input.history,
      input.cycleLengthPreference,
    );
    const stats = cycleStats(input.history);
    const periodLength = clampPeriod(input.avgPeriodLength);

    // Roll the "cycle start" forward until it is the cycle that contains today.
    let cycleStart = input.lastPeriodStart;
    let elapsed = daysBetween(fromISODate(cycleStart), fromISODate(today));
    // Real day count since her last logged period (shown as "Day N").
    const actualDay = Math.max(1, elapsed + 1);
    // Detect overdue BEFORE rolling: today has passed the expected next period
    // start but the user hasn't logged a new period yet. Per spec: expose this
    // flag so the UI can prompt — never auto-reset the cycle silently.
    // NOTE: elapsed === cycleLength means today IS the due date, not "past" it —
    // use strict > so we don't roll one extra cycle on the exact due day.
    const isOverdue = elapsed >= cycleLength;
    const pastDue = elapsed - cycleLength;
    // Late but within the grace period: same cycle, late luteal, period
    // expected any day. (Previously this rolled into a made-up new cycle and
    // showed "Menstrual / Follicular" and "next period in 27 days".)
    const late = pastDue > 0 && pastDue <= LATE_GRACE_DAYS;
    if (!late) {
      while (elapsed > cycleLength) {
        cycleStart = addDaysISO(cycleStart, cycleLength);
        elapsed -= cycleLength;
      }
    }
    // Guard against a future-dated lastPeriodStart.
    if (elapsed < 0) elapsed = 0;

    // 1-based, capped at cycleLength (due day and late days show the last day).
    const dayOfCycle = Math.min(elapsed + 1, cycleLength);
    const nextPeriodStart = late ? today : addDaysISO(cycleStart, cycleLength);
    const daysUntilNextPeriod = daysBetween(
      fromISODate(today),
      fromISODate(nextPeriodStart),
    );

    // Ovulation 13 days before the next period (client phase doc) — the same day the phase
    // engine centres the Ovulatory phase on.
    const ovulationDate = addDaysISO(cycleStart, ovulationDayFor(cycleLength, periodLength) - 1);
    // Fertile window: 5 days before ovulation through 1 day after.
    const fertileWindow: DateRange = {
      start: addDaysISO(ovulationDate, -5),
      end: addDaysISO(ovulationDate, 1),
    };

    const periodWindow: DateRange = {
      start: cycleStart,
      end: addDaysISO(cycleStart, periodLength - 1),
    };

    const currentPhase = late ? 'luteal' : phaseForDay(dayOfCycle, cycleLength, periodLength);

    return {
      dayOfCycle,
      cycleLength,
      currentPhase,
      nextPeriodStart,
      daysUntilNextPeriod,
      ovulationDate,
      fertileWindow,
      periodWindow,
      isOverdue,
      daysLate: late ? pastDue : 0,
      actualDay,
      estimateStale: pastDue > LATE_GRACE_DAYS,
      ...(stats.typical !== null && {
        cycleRange: { min: stats.min!, max: stats.max!, typical: stats.typical, count: stats.lengths.length },
      }),
    };
  }
}

/**
 * Day of cycle (1-based) on any date, from a prediction — the one rule the
 * calendar, week outlook and task scores all use, so they agree with Today.
 * While her period is late, days up to today stay on the last cycle day (late
 * luteal) and future days assume the new period starts tomorrow.
 */
export function cycleDayOn(prediction: Prediction, dateISO: string): number {
  const L = prediction.cycleLength;
  const elapsed = daysBetween(fromISODate(prediction.periodWindow.start), fromISODate(dateISO));
  const late = prediction.daysLate ?? 0;
  // Due today (not logged yet) counts like late: today stays the last cycle
  // day, the new cycle is projected from tomorrow — exactly what Home shows.
  const waiting = late > 0 || (prediction.isOverdue && !prediction.estimateStale);
  if (waiting && elapsed >= L) {
    const todayElapsed = L + late;
    if (elapsed <= todayElapsed) return L;
    const intoNew = elapsed - (todayElapsed + 1);
    return (intoNew % L) + 1;
  }
  return ((elapsed % L) + L) % L + 1;
}

/** Default engine instance used across the app. */
export const predictionEngine: PredictionEngine = new LocalStatisticalEngine();

export function predict(input: PredictInput): Prediction {
  return predictionEngine.predict(input);
}
