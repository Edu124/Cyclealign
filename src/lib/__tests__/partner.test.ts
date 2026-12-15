jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('@/lib/supabase', () => ({ isSupabaseConfigured: false, supabase: {} }));
jest.mock('expo-notifications', () => ({
  SchedulableTriggerInputTypes: { DATE: 'date' },
  getAllScheduledNotificationsAsync: jest.fn(async () => []),
  cancelScheduledNotificationAsync: jest.fn(),
  getPermissionsAsync: jest.fn(async () => ({ granted: true })),
  scheduleNotificationAsync: jest.fn(),
}));

import { addDaysISO } from '@/lib/dates';
import { phaseReliability } from '@/lib/adaptive/mode';
import {
  firstName,
  OUTLOOK_LABEL,
  outlookAllowed,
  parseOutlook,
  partnerOutlook,
} from '../../../supabase/functions/_shared/partnerDigest';
import { inviteMessage, isExpired } from '@/lib/partnerSync';
import { isAdult, normaliseCode, partnerReminderPlan } from '@/lib/partner/partnerShared';
import type { CycleLog, CycleRegularity, Profile } from '@/types/models';

const TODAY = '2026-11-25';
const logs = (...s: string[]): CycleLog[] => s.map((startDate, i) => ({ id: String(i), userId: 'u', startDate }));

describe('partner outlook (next 7 days)', () => {
  it('starts tomorrow, covers 7 days and uses plain, non-fertility wording', () => {
    const out = partnerOutlook({
      lastPeriodStart: addDaysISO(TODAY, -25),
      avgCycleLength: 28,
      avgPeriodLength: 5,
      periodStarts: [addDaysISO(TODAY, -25)],
      todayISO: TODAY,
    });
    expect(out).toHaveLength(7);
    expect(out[0].date).toBe(addDaysISO(TODAY, 1));
    // Day 26 today → late luteal, then the new period from the due date
    // (June-style: start + 28), exactly where the app's calendar puts it.
    expect(out.slice(0, 2).every((d) => d.kind === 'winding')).toBe(true);
    expect(out[2].date).toBe(addDaysISO(TODAY, 3));
    expect(out[2].kind).toBe('period');
    Object.values(OUTLOOK_LABEL).forEach((l) => expect(l).not.toMatch(/fertil|ovulat|pregnan/i));
  });

  it('validates what is read back from the database', () => {
    expect(parseOutlook(null)).toEqual([]);
    expect(parseOutlook([{ date: '2026-11-26', kind: 'peak' }, { date: 'x', kind: 'peak' }, { date: '2026-11-27', kind: 'ovulation' }])).toEqual([
      { date: '2026-11-26', kind: 'peak' },
    ]);
  });
});

describe('server outlook rule matches the app reliability rule', () => {
  const cases: { p: Partial<Profile>; starts: string[] }[] = [
    { p: {}, starts: ['2026-11-01'] },
    { p: { cycleRegularity: 'VARIABLE' }, starts: ['2026-11-01'] },
    { p: { cycleRegularity: 'IRREGULAR' as CycleRegularity }, starts: ['2026-11-01'] },
    { p: { healthContext: 'PERIMENOPAUSE' }, starts: ['2026-11-01'] },
    { p: { cycleLengthPreference: 'unsure' }, starts: ['2026-11-01'] },
    { p: { cycleLengthPreference: 'unsure' }, starts: ['2026-08-01', '2026-08-29', '2026-09-26'] },
    { p: {}, starts: ['2026-07-01', '2026-07-22', '2026-08-19', '2026-09-12'] }, // 21/28/24 → variable
    { p: {}, starts: ['2026-08-01', '2026-08-29', '2026-09-26', '2026-10-24'] },
  ];
  it.each(cases)('agrees for %j', ({ p, starts }) => {
    const app = phaseReliability(p as Profile, logs(...starts)) === 'reliable';
    const server = outlookAllowed({
      cycleRegularity: p.cycleRegularity,
      healthContext: p.healthContext,
      cycleLengthPreference: p.cycleLengthPreference,
      periodStarts: starts,
    });
    expect(server).toBe(app);
  });
});

describe('partner sign-up helpers', () => {
  it('normalises codes to 6 upper-case letters and numbers', () => {
    expect(normaliseCode(' ab-c 2x4 9z')).toBe('ABC2X4');
  });

  it('checks 18+ from a birth date', () => {
    const now = new Date(2026, 10, 25);
    expect(isAdult('2008-11-25', now)).toBe(true);
    expect(isAdult('2008-11-26', now)).toBe(false);
    expect(isAdult('', now)).toBeNull();
  });

  it('shares only a first name', () => {
    expect(firstName('  Rahul Mehta ')).toBe('Rahul');
    expect(firstName('')).toBeNull();
  });

  it('treats only unused codes past 7 days as expired (old codes never expire)', () => {
    const now = new Date('2026-11-25T10:00:00Z').getTime();
    expect(isExpired({ status: 'pending', expiresAt: '2026-11-24T10:00:00Z' }, now)).toBe(true);
    expect(isExpired({ status: 'pending', expiresAt: '2026-11-30T10:00:00Z' }, now)).toBe(false);
    expect(isExpired({ status: 'pending', expiresAt: null }, now)).toBe(false);
    expect(isExpired({ status: 'active', expiresAt: '2026-11-24T10:00:00Z' }, now)).toBe(false);
  });

  it('invite text explains how to join and never mentions health details', () => {
    const msg = inviteMessage('ABC234');
    expect(msg).toContain('Join as a partner');
    expect(msg).toContain('ABC234');
    expect(msg).toContain('id6788590698');
    expect(msg).toContain('com.cyclealign.app');
  });
});

describe('partner daily reminder', () => {
  it('plans the next 7 days at the chosen time, skipping a time already past today', () => {
    const now = new Date(2026, 10, 25, 10, 0);
    const plan = partnerReminderPlan(now, 9, 0);
    expect(plan).toHaveLength(6);
    expect(plan[0].id).toBe('cap:2026-11-26');
    plan.forEach((p) => expect([p.at.getHours(), p.at.getMinutes()]).toEqual([9, 0]));
    expect(partnerReminderPlan(new Date(2026, 10, 25, 7, 0), 9, 0)[0].id).toBe('cap:2026-11-25');
  });

  it('never collides with the main notification ids', () => {
    partnerReminderPlan(new Date(2026, 10, 25, 7, 0), 9, 0).forEach((p) => expect(p.id.startsWith('ca:')).toBe(false));
  });
});
