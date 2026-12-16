/**
 * Phase days must match the client's original phase document:
 * 28-day cycle, 5-day period → Menstrual 1–5, Follicular 6–13,
 * Ovulatory 14–16, early Luteal 17–21, late Luteal 22–28.
 * Same table on the partner server.
 */
import { getPhases, ovulationDayFor } from '../phases';
import { capacityPhaseFromDay } from '@/lib/intelligence/capacity';
import { capacityPhaseForDate } from '../../../../supabase/functions/_shared/partnerDigest';
import { addDaysISO } from '@/lib/dates';

const DOC_28: Record<number, string> = {};
for (let d = 1; d <= 28; d++) {
  DOC_28[d] = d <= 5 ? 'menstrual' : d <= 13 ? 'follicular' : d <= 16 ? 'ovulatory' : d <= 21 ? 'luteal_early' : 'luteal_late';
}

describe("client phase document", () => {
  it('28-day cycle matches the document day by day (app)', () => {
    for (let d = 1; d <= 28; d++) expect([d, capacityPhaseFromDay(d, 28, 5)]).toEqual([d, DOC_28[d]]);
    expect(ovulationDayFor(28, 5)).toBe(15);
    expect(getPhases(28, 5).map((p) => p.range)).toEqual([[1, 5], [6, 13], [14, 16], [17, 28]]);
  });

  it('28-day cycle matches the document day by day (partner server)', () => {
    const start = '2026-12-01';
    for (let d = 1; d <= 28; d++) {
      const date = addDaysISO(start, d - 1);
      const phase = capacityPhaseForDate({ lastPeriodStart: start, avgCycleLength: 28, avgPeriodLength: 5, periodStarts: [start], todayISO: date, asOfISO: start });
      expect([d, phase]).toEqual([d, DOC_28[d]]);
    }
  });

  it.each([
    // L, ovulatory window, late luteal from
    [24, [10, 12], 18],
    [32, [18, 20], 26],
    [35, [21, 23], 29],
  ])('%i-day cycle scales from the next period', (L, [ovA, ovB], lateFrom) => {
    const ov = getPhases(L, 5).find((p) => p.key === 'ovulation')!;
    expect(ov.range).toEqual([ovA, ovB]);
    expect(capacityPhaseFromDay(lateFrom - 1, L, 5)).toBe('luteal_early');
    expect(capacityPhaseFromDay(lateFrom, L, 5)).toBe('luteal_late');
    expect(capacityPhaseFromDay(L, L, 5)).toBe('luteal_late');
  });

  it('short cycles never put ovulation inside the period and keep an early luteal', () => {
    for (const L of [15, 18, 21]) for (const P of [3, 5, 7]) {
      const [m, f, o, l] = getPhases(L, P);
      expect(o.range[0]).toBeGreaterThan(m.range[1]);
      expect(f.range[1]).toBe(o.range[0] - 1);
      expect(capacityPhaseFromDay(l.range[0], L, P)).toBe('luteal_early');
      expect(capacityPhaseFromDay(L, L, P)).toBe('luteal_late');
    }
  });
});
