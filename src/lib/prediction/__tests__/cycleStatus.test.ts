import { predict, LATE_GRACE_DAYS } from '@/lib/prediction/engine';
import { cycleStatus } from '@/lib/prediction/status';

// The client's video (16 Dec, 28-day cycle): she moved her November period
// date around and Home showed "Day 28" for every date from 4 to 19 Nov, then
// jumped to "Day 16" for 3 Nov.
const now = new Date(2026, 11, 16, 16, 56);
const on = (start: string) =>
  cycleStatus(predict({ lastPeriodStart: start, avgCycleLength: 28, avgPeriodLength: 5, history: [{ id: 'x', startDate: start } as any], now }));

describe('Day shown on Home = real days since her last period', () => {
  it('changes with every date she picks — never frozen on the last cycle day', () => {
    const days = ['2026-11-04', '2026-11-10', '2026-11-17', '2026-11-19'].map((d) => on(d).day);
    expect(days).toEqual([43, 37, 30, 28]);
  });

  it('a late period says so, with the number of days late', () => {
    const s = on('2026-11-15'); // due 13 Dec
    expect(s.kind).toBe('late');
    expect(s.day).toBe(32);
    expect(s.note).toBe('Period 3 days late — tap ✎ to log it when it starts.');
  });

  it('long overdue: no made-up new cycle — asks her to update the date', () => {
    const s = on('2026-11-03');
    expect(s.kind).toBe('stale');
    expect(s.day).toBe(44);
    expect(s.note).toMatch(/may be out of date/);
  });

  it('no jump at the grace boundary: neighbouring dates are one day apart', () => {
    const last = 28 + LATE_GRACE_DAYS;
    expect(on('2026-11-04').day - on('2026-11-05').day).toBe(1);
    expect(on('2026-11-03').day - on('2026-11-04').day).toBe(1);
    expect(on('2026-11-04').day).toBe(last + 1);
  });

  it('on track: same as before, no note', () => {
    const s = on('2026-11-24');
    expect(s).toEqual({ kind: 'on_track', day: 23, note: null });
  });

  it('due today', () => {
    expect(on('2026-11-18').kind).toBe('due');
    expect(on('2026-11-18').day).toBe(29);
  });
});

import { phaseReliability } from '@/lib/adaptive/mode';
describe('Long-overdue period date softens phase advice everywhere', () => {
  const profile = { avgCycleLength: 28, cycleLengthPreference: 'known' as const };
  it('reliable while on track or up to 14 days late, partial after', () => {
    expect(phaseReliability(profile, [{ startDate: '2026-11-24' }], now)).toBe('reliable');
    expect(phaseReliability(profile, [{ startDate: '2026-11-04' }], now)).toBe('reliable');
    expect(phaseReliability(profile, [{ startDate: '2026-11-03' }], now)).toBe('partial');
  });
});
