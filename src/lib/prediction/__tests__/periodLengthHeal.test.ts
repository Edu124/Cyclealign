jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('@/lib/supabase', () => ({ isSupabaseConfigured: false, supabase: {} }));

import { healedPeriodLength, periodLengthFromLogs } from '@/lib/prediction/periodLength';
import { getPhases } from '@/lib/prediction/phases';
import { useAppStore } from '@/lib/stores/useAppStore';

const log = (startDate: string, endDate: string | null) => ({ id: startDate, userId: 'u', startDate, endDate });

describe('Period length is never learned from a start-only edit', () => {
  it('start == end (start tapped, no end) is not a 1-day period', () => {
    expect(periodLengthFromLogs([log('2026-12-14', '2026-12-14')], 5)).toBe(5);
  });
  it('real marked ranges still count', () => {
    expect(periodLengthFromLogs([log('2026-12-14', '2026-12-18'), log('2026-11-16', '2026-11-20')], 3)).toBe(5);
  });
  it('repairs a stored 1-day length when no real range exists', () => {
    expect(healedPeriodLength(1, [log('2026-12-14', '2026-12-14')])).toBe(5);
    expect(healedPeriodLength(4, [])).toBe(4);
    expect(healedPeriodLength(1, [log('2026-12-14', '2026-12-16')])).toBe(3);
  });
  it('never overrides a length she chose herself (settings or onboarding)', () => {
    expect(healedPeriodLength(6, [log('2026-12-14', '2026-12-17')])).toBe(6);
  });
  it("client's case: with 5 days, day 4 is Menstrual (it showed Follicular with 1)", () => {
    const phases = getPhases(28, healedPeriodLength(1, [log('2026-12-14', '2026-12-14')]));
    expect(phases[0].range).toEqual([1, 5]);
  });
});

describe('Edit calendar: tapping only the start day', () => {
  beforeEach(() => {
    useAppStore.setState({
      profile: { id: 'u', name: 'V', gender: 'female', birthDate: '1990-01-01', avgCycleLength: 28, avgPeriodLength: 5 } as any,
      cycleLogs: [log('2026-11-15', null)] as any,
    });
  });
  it('keeps her 5-day period length and stores no end date', () => {
    useAppStore.getState().editLastPeriodRange('2026-12-14', null);
    expect(useAppStore.getState().profile?.avgPeriodLength).toBe(5);
    expect(useAppStore.getState().cycleLogs[0]).toMatchObject({ startDate: '2026-12-14', endDate: null });
  });
  it('settings change survives an app restart', () => {
    useAppStore.setState({ cycleLogs: [log('2026-12-14', '2026-12-17')] as any });
    useAppStore.getState().updateProfile({ avgPeriodLength: 6 });
    useAppStore.getState().healPeriodLength();
    expect(useAppStore.getState().profile?.avgPeriodLength).toBe(6);
  });
  it('marking a full period (start and end) still learns her real length', () => {
    useAppStore.getState().editLastPeriodRange('2026-12-14', '2026-12-17');
    expect(useAppStore.getState().profile?.avgPeriodLength).toBe(4);
  });
  it('heals an account that already has 1 day saved', () => {
    useAppStore.setState({ profile: { ...useAppStore.getState().profile!, avgPeriodLength: 1 } });
    useAppStore.getState().healPeriodLength();
    expect(useAppStore.getState().profile?.avgPeriodLength).toBe(5);
  });
});
