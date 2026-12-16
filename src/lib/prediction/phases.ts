import { PhaseInfo, PhaseKey } from '@/types/models';

export const PHASE_ORDER: PhaseKey[] = [
  'menstrual',
  'follicular',
  'ovulation',
  'luteal',
];

/**
 * Phase boundaries follow the client's original phase document (28-day cycle:
 * Menstrual 1–P, Follicular P+1–13, Ovulatory 14–16, early Luteal 17–21,
 * late Luteal 22–28), counted back from the next period so they scale to any
 * cycle length:
 *  - ovulation day = 13 days before the next period (day 15 of 28), window
 *    one day either side (14–16). Real-world data (Bull et al. 2019, 600k
 *    cycles) puts the average luteal phase at ~12–13 days, so this fits.
 *  - late Luteal = the last 7 days (the usual pre-period window).
 * Day ranges are 1-based and inclusive.
 */
export const DAYS_OVULATION_BEFORE_PERIOD = 13;
export const LATE_LUTEAL_DAYS = 7;

/**
 * Estimated ovulation day (1-based): day cycleLength − 13 (day 15 of a 28-day
 * cycle), never inside the period. The engine's ovulation date and fertile
 * window use this same day. Keep in sync with supabase/functions/_shared/partnerDigest.ts.
 */
export function ovulationDayFor(cycleLength: number, periodLength: number): number {
  const clampedPeriod = Math.max(1, Math.min(Math.round(periodLength) || 5, 15));
  return Math.max(clampedPeriod + 2, cycleLength - DAYS_OVULATION_BEFORE_PERIOD);
}

/**
 * Is this luteal day in the LATE part? The last 7 days of the cycle; if a very
 * short cycle leaves a luteal phase under 10 days, split it in half instead
 * so there is still an early part.
 */
export function isLateLuteal(dayOfCycle: number, lutealStart: number, cycleLength: number): boolean {
  const len = cycleLength - lutealStart + 1;
  if (len >= 10) return dayOfCycle > cycleLength - LATE_LUTEAL_DAYS;
  return dayOfCycle > (lutealStart + cycleLength) / 2;
}

export function getPhases(
  cycleLength: number,
  periodLength: number,
): PhaseInfo[] {
  const clampedPeriod = Math.max(1, Math.min(Math.round(periodLength) || 5, 15));
  // Ovulation day, 1-based. Guard so it never collides with the period.
  const ovulationDay = ovulationDayFor(cycleLength, clampedPeriod);
  // Treat ovulation as a short 3-day window centred on the ovulation day.
  const ovStart = Math.max(clampedPeriod + 1, ovulationDay - 1);
  const ovEnd = Math.min(cycleLength - 1, ovulationDay + 1);

  return [
    {
      key: 'menstrual',
      title: 'Menstrual',
      subtitle: 'Your period — rest and renew',
      range: [1, clampedPeriod],
    },
    {
      key: 'follicular',
      title: 'Follicular',
      subtitle: 'Energy rising — fresh starts',
      range: [clampedPeriod + 1, ovStart - 1],
    },
    {
      key: 'ovulation',
      title: 'Ovulatory',
      subtitle: 'Estimated mid-cycle window',
      range: [ovStart, ovEnd],
    },
    {
      key: 'luteal',
      title: 'Luteal',
      subtitle: 'Winding down — be gentle',
      range: [ovEnd + 1, cycleLength],
    },
  ];
}

/** Map a 1-based day-of-cycle to its phase for the given cycle. */
export function phaseForDay(
  dayOfCycle: number,
  cycleLength: number,
  periodLength: number,
): PhaseKey {
  const phases = getPhases(cycleLength, periodLength);
  for (const phase of phases) {
    const [from, to] = phase.range;
    if (dayOfCycle >= from && dayOfCycle <= to) return phase.key;
  }
  // Fallback for any rounding edge-cases at the very end of the cycle.
  return 'luteal';
}
