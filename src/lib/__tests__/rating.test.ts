jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

import { RATING_RULES, ratingBlockReason, storeName, storeReviewUrls, type RatingContext, type RatingState } from '../rating';

const DAY = 86_400_000;
const NOW = new Date(2026, 10, 11, 12, 0).getTime();

const engaged: RatingState = {
  firstSeenAt: NOW - 10 * DAY,
  activeDays: ['2026-11-02', '2026-11-04', '2026-11-08', '2026-11-11'],
  shownCount: 0,
  lastShownAt: null,
  rated: false,
  optedOut: false,
};
const ctx: RatingContext = {
  now: NOW,
  platform: 'ios',
  enabled: true,
  signedInAndOnboarded: true,
  checkIns: 5,
  otherPromptRecently: false,
};

describe('rating prompt eligibility', () => {
  it('asks an engaged user on iOS and Android', () => {
    expect(ratingBlockReason(engaged, ctx)).toBeNull();
    expect(ratingBlockReason(engaged, { ...ctx, platform: 'android' })).toBeNull();
  });

  it('never asks new users, during onboarding, or on the web', () => {
    expect(ratingBlockReason({ ...engaged, firstSeenAt: NOW - DAY }, ctx)).toBe('too_new');
    expect(ratingBlockReason({ ...engaged, activeDays: ['2026-11-11'] }, ctx)).toBe('not_enough_active_days');
    expect(ratingBlockReason(engaged, { ...ctx, checkIns: 1 })).toBe('not_enough_check_ins');
    expect(ratingBlockReason(engaged, { ...ctx, signedInAndOnboarded: false })).toBe('not_onboarded');
    expect(ratingBlockReason(engaged, { ...ctx, platform: 'web' })).toBe('no_store_on_platform');
  });

  it('stops for good after Rate or "Don\'t ask again", and after the max number of asks', () => {
    expect(ratingBlockReason({ ...engaged, rated: true }, ctx)).toBe('already_rated');
    expect(ratingBlockReason({ ...engaged, optedOut: true }, ctx)).toBe('opted_out');
    expect(ratingBlockReason({ ...engaged, shownCount: RATING_RULES.maxAsks }, ctx)).toBe('max_asks');
  });

  it('waits after "Maybe later"', () => {
    expect(ratingBlockReason({ ...engaged, shownCount: 1, lastShownAt: NOW - 3 * DAY }, ctx)).toBe('asked_recently');
    expect(ratingBlockReason({ ...engaged, shownCount: 1, lastShownAt: NOW - 31 * DAY }, ctx)).toBeNull();
  });

  it('never stacks on another pop-up, or when switched off (evenings are fine: it is in-app)', () => {
    expect(ratingBlockReason(engaged, { ...ctx, otherPromptRecently: true })).toBe('other_prompt');
    expect(ratingBlockReason(engaged, { ...ctx, enabled: false })).toBe('switched_off');
  });

  it('links to the right store', () => {
    expect(storeName('ios')).toBe('the App Store');
    expect(storeName('android')).toBe('Google Play');
    expect(storeReviewUrls('ios')[0]).toContain('id6788590698?action=write-review');
    expect(storeReviewUrls('android')[1]).toBe('https://play.google.com/store/apps/details?id=com.cyclealign.app');
  });
});

import { withAccountHistory } from '@/lib/rating';
describe('reinstall does not restart the wait for an existing account', () => {
  it('counts from account creation and from her check-in days', () => {
    const fresh = { firstSeenAt: NOW, activeDays: ['2026-12-17'], shownCount: 0, lastShownAt: null, rated: false, optedOut: false };
    const s = withAccountHistory(fresh, new Date(NOW - 40 * DAY).toISOString(), ['2026-12-10', '2026-12-12', '2026-12-14']);
    expect(s.firstSeenAt).toBe(NOW - 40 * DAY);
    expect(s.activeDays.length).toBe(4);
    expect(ratingBlockReason(s, { ...ctx, checkIns: 3 })).toBeNull();
  });
});

describe('2-day rule (client request 17 Dec)', () => {
  const base = { activeDays: ['2026-11-09', '2026-11-11'], shownCount: 0, lastShownAt: null, rated: false, optedOut: false };
  it('shows from 2 days after first open, with 2 active days and 2 check-ins', () => {
    expect(ratingBlockReason({ ...base, firstSeenAt: NOW - 2 * DAY }, { ...ctx, checkIns: 2 })).toBeNull();
  });
  it('not before 2 days, and not with a single active day', () => {
    expect(ratingBlockReason({ ...base, firstSeenAt: NOW - 1 * DAY }, { ...ctx, checkIns: 2 })).toBe('too_new');
    expect(ratingBlockReason({ ...base, activeDays: ['2026-11-11'], firstSeenAt: NOW - 5 * DAY }, { ...ctx, checkIns: 2 })).toBe('not_enough_active_days');
  });
});
