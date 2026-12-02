jest.mock('@/lib/supabase', () => ({ isSupabaseConfigured: false, supabase: {} }));

import type { WeeklyTopic } from '@/types/models';
import { isWithinWindow, ROTATION_DAYS, selectFeaturedTopic, weekKey, type TopicHistoryEntry } from '../selectTopic';
import { isFeaturable, openQueueItems } from '../api';

const t = (code: string, tags: WeeklyTopic['phaseTags'], category: string, extra: Partial<WeeklyTopic> = {}): WeeklyTopic => ({
  id: `id-${code}`,
  code,
  title: `Question ${code}`,
  body: null,
  isActive: false,
  weekStart: null,
  createdAt: '2026-10-01T00:00:00Z',
  category,
  phaseTags: tags,
  format: 'text',
  ...extra,
});

const LIB: WeeklyTopic[] = [
  t('T01', ['menstrual'], 'Comfort & care'),
  t('T02', ['menstrual'], 'Expectations'),
  t('T07', ['follicular'], 'Fresh starts'),
  t('T13', ['ovulation'], 'Confidence'),
  t('T19', ['luteal'], 'Mental load'),
  t('T25', ['all'], 'Work & productivity'),
  t('T26', ['all'], 'Relationships'),
  t('T29', ['all'], 'Self-care'),
];

const TODAY = '2026-12-02'; // a Wednesday
const pick = (phase: WeeklyTopic['phaseTags'] extends (infer U)[] | undefined ? Exclude<U, 'all'> | null : never, history: TopicHistoryEntry[] = [], topics = LIB) =>
  selectFeaturedTopic({ topics, phase, history, todayISO: TODAY });

describe('Talk featured topic (acceptance tests)', () => {
  it('AT-03: a reliable phase gets a topic tagged to that phase first', () => {
    expect(pick('luteal')?.code).toBe('T19');
    expect(pick('follicular')?.code).toBe('T07');
  });

  it('AT-04 / AT-05: no or uncertain phase only ever gets all-phases topics', () => {
    const chosen = pick(null);
    expect(chosen?.phaseTags).toEqual(['all']);
  });

  it('keeps the same topic for the whole week', () => {
    const history = [{ topicId: 'id-T26', weekKey: weekKey(TODAY), shownOn: '2026-11-30' }];
    expect(pick('luteal', history)?.code).toBe('T26');
  });

  it('AT-13: does not repeat a topic inside the rotation window when alternatives exist', () => {
    const history = [{ topicId: 'id-T19', weekKey: '2026-11-23', shownOn: '2026-11-24' }];
    expect(pick('luteal', history)?.code).not.toBe('T19');
  });

  it('AT-13: repeats only when nothing else is left, choosing the one seen longest ago', () => {
    const only = [LIB[5], LIB[6]];
    const history = [
      { topicId: 'id-T25', weekKey: '2026-11-16', shownOn: '2026-11-17' },
      { topicId: 'id-T26', weekKey: '2026-11-23', shownOn: '2026-11-24' },
    ];
    expect(pick(null, history, only)?.code).toBe('T25');
  });

  it('a topic can come back after the rotation window', () => {
    const long = new Date(Date.parse(TODAY) - (ROTATION_DAYS + 1) * 86_400_000).toISOString().slice(0, 10);
    const history = [
      { topicId: 'id-T25', weekKey: '2026-11-23', shownOn: '2026-11-24' },
      { topicId: 'id-T19', weekKey: weekKey(long), shownOn: long },
    ];
    expect(pick('luteal', history)?.code).toBe('T19');
  });

  it('variety: never two period-themed topics back to back', () => {
    const history = [{ topicId: 'id-T01', weekKey: '2026-11-23', shownOn: '2026-11-24' }];
    const next = pick('menstrual', history);
    expect(next?.phaseTags).not.toContain('menstrual');
  });

  it('AT-14: an admin-pinned topic is shown to everyone, whatever the phase', () => {
    const pinned = t('X1', ['all'], 'Community', { isPinned: true });
    expect(pick('luteal', [], [...LIB, pinned])?.code).toBe('X1');
    expect(pick(null, [], [...LIB, pinned])?.code).toBe('X1');
  });

  it('works with no topics at all', () => {
    expect(pick('luteal', [], [])).toBeNull();
  });

  it('weeks start on Monday', () => {
    expect(weekKey('2026-12-02')).toBe('2026-11-30');
    expect(weekKey('2026-11-30')).toBe('2026-11-30');
    expect(weekKey('2026-12-06')).toBe('2026-11-30');
  });
});

describe('AT-12: scheduling without a release', () => {
  const now = Date.parse('2026-12-02T10:00:00Z');
  it('a scheduled topic goes live at its start time and ends at its end time', () => {
    expect(isFeaturable({ status: 'scheduled', startsAt: '2026-12-03T00:00:00Z', endsAt: null }, now)).toBe(false);
    expect(isFeaturable({ status: 'scheduled', startsAt: '2026-12-01T00:00:00Z', endsAt: null }, now)).toBe(true);
    expect(isFeaturable({ status: 'live', startsAt: null, endsAt: '2026-12-01T00:00:00Z' }, now)).toBe(false);
  });
  it('a scheduled topic without a start time waits; paused, draft and archived never show', () => {
    expect(isFeaturable({ status: 'scheduled', startsAt: null, endsAt: null }, now)).toBe(false);
    for (const status of ['paused', 'draft', 'archived', 'in_review'] as const) {
      expect(isFeaturable({ status, startsAt: null, endsAt: null }, now)).toBe(false);
    }
    expect(isWithinWindow({}, now)).toBe(true);
  });
});

describe('AT-11 / AT-17: moderation queue', () => {
  const item = (id: string, authorId = 'u1') => ({
    type: 'post' as const, id, content: 'x', authorId, authorName: 'A', isAnonymous: false, createdAt: '2026-12-01T00:00:00Z',
  });
  const report = (target: string, at: string, reason = 'inappropriate') => ({ target, reason, created_at: at });

  it('lists reported, still-visible items, most-reported first, with the repeat-offender count', () => {
    const q = openQueueItems(
      [item('a'), item('b', 'u2')],
      { a: 'visible', b: 'visible' },
      [report('a', '2026-12-01T01:00:00Z'), report('b', '2026-12-01T02:00:00Z'), report('b', '2026-12-01T03:00:00Z', 'spam')],
      {},
      { u2: 2 },
    );
    expect(q.map((x) => x.id)).toEqual(['b', 'a']);
    expect(q[0].reports).toBe(2);
    expect(q[0].reasons).toEqual(['inappropriate', 'spam']);
    expect(q[0].priorActions).toBe(2);
  });

  it('a decision takes an item off the queue until it is reported again', () => {
    const reports = [report('a', '2026-12-01T01:00:00Z')];
    expect(openQueueItems([item('a')], { a: 'visible' }, reports, { a: '2026-12-01T05:00:00Z' }, {})).toHaveLength(0);
    const again = [...reports, report('a', '2026-12-02T01:00:00Z')];
    expect(openQueueItems([item('a')], { a: 'visible' }, again, { a: '2026-12-01T05:00:00Z' }, {})).toHaveLength(1);
  });

  it('hidden or removed items are not in the queue', () => {
    const reports = [report('a', '2026-12-01T01:00:00Z')];
    expect(openQueueItems([item('a')], { a: 'hidden' }, reports, {}, {})).toHaveLength(0);
  });
});
