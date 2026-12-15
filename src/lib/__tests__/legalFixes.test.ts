jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('@/lib/supabase', () => ({ isSupabaseConfigured: false, supabase: {} }));
jest.mock('expo-notifications', () => ({ SchedulableTriggerInputTypes: { DATE: 'date' } }));

import { isAdult } from '@/lib/partner/partnerShared';
import { isMissingRelation, readFeed, _resetFeedSource } from '@/lib/talk/feedSource';
import { PREMIUM_PURCHASES_ENABLED } from '@/lib/stores/useSubscription';

describe('18+ age check', () => {
  const now = new Date(2026, 11, 15);
  it('blocks a 17-year-old, allows the 18th birthday', () => {
    expect(isAdult('2009-12-16', now)).toBe(false);
    expect(isAdult('2008-12-15', now)).toBe(true);
    expect(isAdult('1990-01-01', now)).toBe(true);
  });
  it('unknown date is not treated as underage', () => {
    expect(isAdult(null, now)).toBeNull();
  });
});

describe('Talk feed source', () => {
  beforeEach(() => _resetFeedSource());
  it('reads the privacy view when it exists', async () => {
    const seen: string[] = [];
    const res = await readFeed('posts', async (s) => { seen.push(s); return { data: [1], error: null }; });
    expect(seen).toEqual(['community_posts_feed']);
    expect(res.data).toEqual([1]);
  });
  it('falls back to the table before migration 0021 is run, and remembers', async () => {
    const seen: string[] = [];
    const run = async (s: string) => {
      seen.push(s);
      return s.endsWith('_feed')
        ? { data: null, error: { code: 'PGRST205', message: "Could not find the table 'public.post_replies_feed'" } }
        : { data: [2], error: null };
    };
    expect((await readFeed('replies', run)).data).toEqual([2]);
    expect((await readFeed('replies', run)).data).toEqual([2]);
    expect(seen).toEqual(['post_replies_feed', 'post_replies', 'post_replies']);
  });
  it('does not fall back on other errors (e.g. not signed in)', async () => {
    const seen: string[] = [];
    await readFeed('reactions', async (s) => { seen.push(s); return { data: null, error: { code: '42501', message: 'permission denied' } }; });
    expect(seen).toEqual(['post_reactions_feed']);
    expect(isMissingRelation({ code: '42P01' })).toBe(true);
  });
});

describe('Premium sales', () => {
  it('stays off until store billing exists', () => {
    expect(PREMIUM_PURCHASES_ENABLED).toBe(false);
  });
});
