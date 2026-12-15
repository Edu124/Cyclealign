jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('@/lib/supabase', () => ({ isSupabaseConfigured: false, supabase: {} }));
jest.mock('expo-notifications', () => ({ SchedulableTriggerInputTypes: { DATE: 'date' } }));

import { nudgeTime, shouldShowIntroCard } from '@/lib/partner/partnerIntro';

const DAY = 86_400_000;
const now = new Date(2026, 11, 16, 10, 0).getTime();
const base = { flagOn: true, dismissedAt: null, invited: false, isPartnerAccount: false, underage: false, now };

describe('Partner sharing intro card', () => {
  it('shows from day 3 after she started', () => {
    expect(shouldShowIntroCard({ ...base, firstSeenAt: now - 2 * DAY })).toBe(false);
    expect(shouldShowIntroCard({ ...base, firstSeenAt: now - 3 * DAY })).toBe(true);
  });
  it('never for partners, under-18s, after dismissing, once invited, or when switched off', () => {
    const f = now - 10 * DAY;
    expect(shouldShowIntroCard({ ...base, firstSeenAt: f, isPartnerAccount: true })).toBe(false);
    expect(shouldShowIntroCard({ ...base, firstSeenAt: f, underage: true })).toBe(false);
    expect(shouldShowIntroCard({ ...base, firstSeenAt: f, dismissedAt: now })).toBe(false);
    expect(shouldShowIntroCard({ ...base, firstSeenAt: f, invited: true })).toBe(false);
    expect(shouldShowIntroCard({ ...base, firstSeenAt: f, flagOn: false })).toBe(false);
  });
  it('reminder goes a week after she started, at 7 pm, never sooner than tomorrow', () => {
    const a = nudgeTime(now - 1 * DAY, now);
    expect(a.getDate()).toBe(new Date(now - DAY + 7 * DAY).getDate());
    expect(a.getHours()).toBe(19);
    const b = nudgeTime(now - 30 * DAY, now);
    expect(b.getDate()).toBe(new Date(now + DAY).getDate());
  });
});
