import { format } from 'date-fns';
import { PhaseKey, Prediction } from '@/types/models';
import {
  addDaysISO,
  daysBetween,
  fromISODate,
  todayISO,
} from '@/lib/dates';
import { phaseForDay } from '@/lib/prediction/phases';
import { cycleDayOn } from '@/lib/prediction/engine';
import { getPhases } from '@/lib/prediction/phases';
import {
  ACTIVITY_WINDOWS,
  PHASE_STRATEGY,
  PhaseStrategy,
  strategyForPhase,
} from './framework';

/**
 * The scheduling-intelligence engine. Pure functions that turn a Prediction
 * into today / this-week / this-month leadership guidance. All projection is
 * derived from the current cycle's anchor (period start) + cycle length, so it
 * works offline and for any past or future date.
 */

function periodLengthOf(prediction: Prediction): number {
  return (
    daysBetween(
      fromISODate(prediction.periodWindow.start),
      fromISODate(prediction.periodWindow.end),
    ) + 1
  );
}

/** Project the phase for ANY date from a known cycle anchor. */
export function phaseForDate(
  dateISO: string,
  anchorStartISO: string,
  cycleLength: number,
  periodLength: number,
): PhaseKey {
  const elapsed = daysBetween(fromISODate(anchorStartISO), fromISODate(dateISO));
  const mod = ((elapsed % cycleLength) + cycleLength) % cycleLength;
  return phaseForDay(mod + 1, cycleLength, periodLength);
}

/** Convenience: phase for a date using values carried on a Prediction. */
export function phaseForDateFromPrediction(
  prediction: Prediction,
  dateISO: string,
): PhaseKey {
  return phaseForDay(cycleDayOn(prediction, dateISO), prediction.cycleLength, periodLengthOf(prediction));
}

export interface DailyBriefing {
  dateISO: string;
  dayOfCycle: number;
  phase: PhaseKey;
  strategy: PhaseStrategy;
}

export function dailyBriefing(
  prediction: Prediction,
  role?: string | null,
  now: Date = new Date(),
): DailyBriefing {
  return {
    dateISO: todayISO(now),
    dayOfCycle: prediction.dayOfCycle,
    phase: prediction.currentPhase,
    strategy: strategyForPhase(prediction.currentPhase, role),
  };
}

export interface DayOutlook {
  dateISO: string;
  weekday: string; // "Mon"
  dayLabel: string; // "5"
  dayOfCycle: number;
  phase: PhaseKey;
  theme: string;
  isToday: boolean;
}

export function weekOutlook(
  prediction: Prediction,
  now: Date = new Date(),
  days = 7,
): DayOutlook[] {
  const cycleLength = prediction.cycleLength;
  const periodLength = periodLengthOf(prediction);
  const today = todayISO(now);

  const out: DayOutlook[] = [];
  for (let i = 0; i < days; i++) {
    const dateISO = addDaysISO(today, i);
    const dayOfCycle = cycleDayOn(prediction, dateISO);
    const phase = phaseForDay(dayOfCycle, cycleLength, periodLength);
    const d = fromISODate(dateISO);
    out.push({
      dateISO,
      weekday: format(d, 'EEE'),
      dayLabel: format(d, 'd'),
      dayOfCycle,
      phase,
      theme: PHASE_STRATEGY[phase].theme,
      isToday: i === 0,
    });
  }
  return out;
}

export interface PhaseWindow {
  phase: PhaseKey;
  theme: string;
  start: string; // ISO
  end: string; // ISO
}

/** Date ranges for each phase within the current cycle. */
export function cyclePhaseWindows(prediction: Prediction): PhaseWindow[] {
  const anchor = prediction.periodWindow.start;
  const periodLength = periodLengthOf(prediction);
  return getPhases(prediction.cycleLength, periodLength).map((p) => ({
    phase: p.key,
    theme: PHASE_STRATEGY[p.key].theme,
    start: addDaysISO(anchor, p.range[0] - 1),
    end: addDaysISO(anchor, p.range[1] - 1),
  }));
}

export interface RecommendedWindow {
  activity: string;
  phase: PhaseKey;
  theme: string;
  start: string;
  end: string;
}

/**
 * The "plan around your cycle" windows — for each phase, its current or next
 * stretch of days. Built day by day with the SAME rule as Home and the
 * calendar colours (phaseForDateFromPrediction / cycleDayOn), so a late
 * period never shows "Menstrual · Now" while Home says late Luteal.
 */
export function recommendedWindows(
  prediction: Prediction,
  now: Date = new Date(),
): RecommendedWindow[] {
  const today = todayISO(now);
  const L = prediction.cycleLength;
  // Runs of identical phases from one cycle back to two cycles ahead.
  const runs: { phase: PhaseKey; start: string; end: string }[] = [];
  for (let i = -L; i <= 2 * L + 1; i++) {
    const date = addDaysISO(today, i);
    const phase = phaseForDateFromPrediction(prediction, date);
    const last = runs[runs.length - 1];
    if (last && last.phase === phase && last.end === addDaysISO(date, -1)) last.end = date;
    else runs.push({ phase, start: date, end: date });
  }
  const windows = cyclePhaseWindows(prediction);
  return ACTIVITY_WINDOWS.map((a) => {
    const run = runs.find((r) => r.phase === a.phase && r.end >= today);
    const fallback = windows.find((x) => x.phase === a.phase)!;
    return {
      activity: a.activity,
      phase: a.phase,
      theme: fallback.theme,
      start: run?.start ?? fallback.start,
      end: run?.end ?? fallback.end,
    };
  }).sort((x, y) => (x.start < y.start ? -1 : 1));
}

export function monthPlan(prediction: Prediction, now: Date = new Date()) {
  return {
    phaseWindows: cyclePhaseWindows(prediction),
    recommendedWindows: recommendedWindows(prediction, now),
  };
}
