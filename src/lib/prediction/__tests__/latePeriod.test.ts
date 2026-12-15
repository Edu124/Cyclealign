import { cycleDayOn, LATE_GRACE_DAYS, predict } from '../engine';
import { addDaysISO } from '@/lib/dates';
import { phaseForDateFromPrediction } from '@/lib/intelligence/schedule';
import {
  CAPACITY_TO_PHASE_KEY,
  capacityPhaseForDate,
} from '../../../../supabase/functions/_shared/partnerDigest';

const TODAY = '2026-12-15';
const now = new Date(2026, 11, 15);

describe('late period', () => {
  it.each([1, 3, 5, 8, 12, 14])('%i days late stays late luteal of the same cycle', (late) => {
    const p = predict({ lastPeriodStart: addDaysISO(TODAY, -(28 + late)), avgCycleLength: 28, avgPeriodLength: 5, now });
    expect(p.currentPhase).toBe('luteal');
    expect(p.isOverdue).toBe(true);
    expect(p.daysLate).toBe(late);
    expect(p.dayOfCycle).toBe(28);
    expect(p.nextPeriodStart).toBe(TODAY); // expected any day — not "in 27 days"
    expect(p.daysUntilNextPeriod).toBe(0);
  });

  it('due day itself is the last day of the cycle, not late', () => {
    const p = predict({ lastPeriodStart: addDaysISO(TODAY, -28), avgCycleLength: 28, avgPeriodLength: 5, now });
    expect(p.daysLate).toBe(0);
    expect(p.currentPhase).toBe('luteal');
    expect(p.nextPeriodStart).toBe(TODAY);
  });

  it('beyond the grace period, assumes missed logs and rolls forward (still overdue)', () => {
    const p = predict({ lastPeriodStart: addDaysISO(TODAY, -(28 + LATE_GRACE_DAYS + 3)), avgCycleLength: 28, avgPeriodLength: 5, now });
    expect(p.daysLate).toBe(0);
    expect(p.isOverdue).toBe(true);
    expect(p.dayOfCycle).toBe(LATE_GRACE_DAYS + 4); // 17 days into the rolled cycle = day 18
  });

  it('calendar: late days stay luteal, the new period is projected from tomorrow', () => {
    const p = predict({ lastPeriodStart: addDaysISO(TODAY, -33), avgCycleLength: 28, avgPeriodLength: 5, now });
    expect(phaseForDateFromPrediction(p, addDaysISO(TODAY, -2))).toBe('luteal');
    expect(phaseForDateFromPrediction(p, TODAY)).toBe('luteal');
    expect(cycleDayOn(p, addDaysISO(TODAY, 1))).toBe(1);
    expect(phaseForDateFromPrediction(p, addDaysISO(TODAY, 1))).toBe('menstrual');
    expect(phaseForDateFromPrediction(p, addDaysISO(TODAY, 6))).toBe('follicular');
  });
});

describe('app and server (partner) agree', () => {
  const cases = [
    { cycle: 28, period: 5 },
    { cycle: 35, period: 6 },
    { cycle: 24, period: 4 },
  ];
  it.each(cases)('every day of a $cycle-day cycle, including late days', ({ cycle, period }) => {
    for (let ago = 0; ago <= cycle + LATE_GRACE_DAYS + 10; ago++) {
      const start = addDaysISO(TODAY, -ago);
      const app = predict({ lastPeriodStart: start, avgCycleLength: cycle, avgPeriodLength: period, now });
      const server = capacityPhaseForDate({
        lastPeriodStart: start, avgCycleLength: cycle, avgPeriodLength: period, periodStarts: [start], todayISO: TODAY,
      });
      expect([ago, CAPACITY_TO_PHASE_KEY[server]]).toEqual([ago, app.currentPhase]);
      // Next 7 days: partner outlook projection == app calendar projection.
      for (let d = 1; d <= 7; d++) {
        const date = addDaysISO(TODAY, d);
        const s = capacityPhaseForDate({
          lastPeriodStart: start, avgCycleLength: cycle, avgPeriodLength: period, periodStarts: [start], todayISO: date, asOfISO: TODAY,
        });
        expect([ago, d, CAPACITY_TO_PHASE_KEY[s]]).toEqual([ago, d, phaseForDateFromPrediction(app, date)]);
      }
    }
  });
});
