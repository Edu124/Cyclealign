/**
 * The cycle calculation is the base of the app: every feature that shows or
 * uses a phase must agree with Home for the same day. Runs many cycle
 * lengths, period lengths, settings and dates (on time, due, late, long
 * overdue) and checks Home, Calendar colours, Calendar windows, task scores,
 * the partner server and notifications against each other.
 */
import { addDaysISO, fromISODate } from '@/lib/dates';
import { predict } from '@/lib/prediction/engine';
import { phaseForDateFromPrediction, recommendedWindows } from '@/lib/intelligence/schedule';
import { phaseForDate as taskPhaseForDate } from '@/lib/intelligence/taskScore';
import { capacityPhaseFor } from '@/lib/intelligence/capacity';
import { CAPACITY_TO_PHASE_KEY, capacityPhaseForDate } from '../../../supabase/functions/_shared/partnerDigest';
import { buildPlan } from '@/lib/notify/decide';
import { BUNDLED_LIBRARY } from '@/lib/notify/library';
import type { CycleLog, RhythmPreference } from '@/types/models';

const TODAY = '2026-12-17';
const now = new Date(2026, 11, 17, 7, 0);

type Case = { L: number; P: number; pref: RhythmPreference; ago: number; history: CycleLog[]; last: string };
const cases: Case[] = [];
for (const L of [24, 28, 32, 35])
  for (const P of [3, 5, 7])
    for (const pref of ['known', 'varies'] as RhythmPreference[])
      for (const ago of [0, 3, 10, L - 1, L, L + 1, L + 5, L + 14, L + 15, L + 30]) {
        const last = addDaysISO(TODAY, -ago);
        // Earlier cycles logged 30 days apart — differs from L, so "known" vs "varies" matters.
        const history: CycleLog[] = [0, 30, 60].map((d, i) => ({ id: String(i), userId: 'u', startDate: addDaysISO(last, -d) }));
        cases.push({ L, P, pref, ago, history, last });
      }

const name = (c: Case) => `L${c.L} P${c.P} ${c.pref} last period ${c.ago}d ago`;

describe('every feature agrees with Home on the phase of each day', () => {
  it.each(cases.map((c) => [name(c), c] as const))('%s', (_n, c) => {
    const p = predict({ lastPeriodStart: c.last, avgCycleLength: c.L, avgPeriodLength: c.P, history: c.history, cycleLengthPreference: c.pref, now });
    // Home today
    expect(phaseForDateFromPrediction(p, TODAY)).toBe(p.currentPhase);
    expect(CAPACITY_TO_PHASE_KEY[capacityPhaseFor(p)]).toBe(p.currentPhase);

    for (let i = 0; i <= 45; i++) {
      const d = addDaysISO(TODAY, i);
      const cal = phaseForDateFromPrediction(p, d);
      // Task scores (Calendar / Today tasks)
      expect(CAPACITY_TO_PHASE_KEY[taskPhaseForDate(d, p)]).toBe(cal);
      // Partner server (digest + 7-day outlook)
      const server = capacityPhaseForDate({
        lastPeriodStart: c.last, avgCycleLength: c.L, avgPeriodLength: c.P,
        periodStarts: c.history.map((h) => h.startDate), todayISO: d, asOfISO: TODAY, cycleLengthPreference: c.pref,
      });
      expect(CAPACITY_TO_PHASE_KEY[server]).toBe(cal);
    }

    // Calendar "Plan around your cycle": today's phase window contains today,
    // and every day inside each window really is that phase.
    for (const w of recommendedWindows(p, now)) {
      for (let d = w.start; d <= w.end; d = addDaysISO(d, 1)) {
        expect(phaseForDateFromPrediction(p, d)).toBe(w.phase);
      }
      if (w.phase === p.currentPhase) expect(w.start <= TODAY && TODAY <= w.end).toBe(true);
    }

    // Notifications: today's planned phase (when it states one) matches Home.
    const plan = buildPlan({
      userKey: 'u', now, library: BUNDLED_LIBRARY, sent: [],
      prefs: { enabled: true, dailyHour: 9, dailyMinute: 0, eveningCheckin: false, eveningHour: 20, eveningMinute: 0, periodConfirm: false },
      cycle: { mode: 'regular', reliability: 'reliable', lastPeriodStart: c.last, avgCycleLength: c.L, avgPeriodLength: c.P, history: c.history, cycleLengthPreference: c.pref },
      dailyLogs: {},
    });
    if (plan.today.phase) expect(plan.today.phase).toBe(p.currentPhase);
    expect(plan.items.some((x) => x.type === 'daily_guidance')).toBe(true);
  });

  it('her typed cycle length is what every feature uses', () => {
    const history: CycleLog[] = [0, 30, 60].map((d, i) => ({ id: String(i), userId: 'u', startDate: addDaysISO('2026-12-01', -d) }));
    const p = predict({ lastPeriodStart: '2026-12-01', avgCycleLength: 32, avgPeriodLength: 5, history, cycleLengthPreference: 'known', now });
    expect(p.cycleLength).toBe(32);
    expect(p.nextPeriodStart).toBe('2027-01-02');
    const menstrual = recommendedWindows(p, now).find((w) => w.phase === 'menstrual')!;
    expect(menstrual.start).toBe('2027-01-02');
    expect(fromISODate(menstrual.end).getDate()).toBe(6);
  });
});
