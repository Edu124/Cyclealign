jest.mock('@/lib/supabase', () => ({ isSupabaseConfigured: false, supabase: {} }));

import type { WeeklyTopic } from '@/types/models';
import { parseTalkSettings, participationRate, validateTopicDraft, type TopicDraft } from '../api';
import { selectFeaturedTopic } from '../selectTopic';

const draft = (over: Partial<TopicDraft> = {}): TopicDraft => ({
  title: 'What helps you rest?',
  body: '',
  category: 'Self-care',
  phaseTags: ['all'],
  format: 'text',
  pollOptions: [],
  status: 'draft',
  startsAt: null,
  endsAt: null,
  commentsEnabled: true,
  allowAnonymous: true,
  pinned: false,
  ...over,
});

describe('AT-12: topic editor validation', () => {
  it('accepts a complete topic', () => {
    expect(validateTopicDraft(draft())).toEqual([]);
  });
  it('needs a question and at least one phase tag', () => {
    expect(validateTopicDraft(draft({ title: '  ' }))).toContain('Write the question.');
    expect(validateTopicDraft(draft({ phaseTags: [] })).length).toBe(1);
  });
  it('polls need 2–5 short options', () => {
    expect(validateTopicDraft(draft({ format: 'poll_text', pollOptions: ['Only one'] }))).toContain('Polls need 2 to 5 options.');
    expect(validateTopicDraft(draft({ format: 'poll', pollOptions: ['a', 'b', 'c', 'd', 'e', 'f'] }))).toContain('Polls need 2 to 5 options.');
    expect(validateTopicDraft(draft({ format: 'text_poll', pollOptions: ['Yes', 'No', ' '] }))).toEqual([]);
  });
  it('scheduled topics need a start, and the end must be after it', () => {
    expect(validateTopicDraft(draft({ status: 'scheduled' }))).toContain('Scheduled topics need a start date.');
    expect(
      validateTopicDraft(draft({ status: 'scheduled', startsAt: '2026-12-10T09:00:00Z', endsAt: '2026-12-09T09:00:00Z' })),
    ).toContain('The end date must be after the start date.');
  });
});

describe('Talk settings (editorial controls)', () => {
  it('keeps rotation between 60 and 90 days and defaults safely', () => {
    expect(parseTalkSettings({ phasePersonalization: false, rotationDays: 30 })).toEqual({ phasePersonalization: false, rotationDays: 60 });
    expect(parseTalkSettings({ rotationDays: 200 }).rotationDays).toBe(90);
    expect(parseTalkSettings(null)).toEqual({ phasePersonalization: true, rotationDays: 75 });
  });

  it('the rotation setting changes when a question may return', () => {
    const topics: WeeklyTopic[] = ['A', 'B'].map((c) => ({
      id: c, code: c, title: c, body: null, isActive: false, weekStart: null, createdAt: '', phaseTags: ['all'], category: c,
    }));
    const history = [
      { topicId: 'B', weekKey: '2026-11-23', shownOn: '2026-11-24' },
      { topicId: 'A', weekKey: '2026-09-21', shownOn: '2026-09-22' }, // 71 days before 2026-12-02
    ];
    expect(selectFeaturedTopic({ topics, phase: null, history, todayISO: '2026-12-02', rotationDays: 60 })?.id).toBe('A');
    // With 90 days nothing is fresh: the one seen longest ago comes back.
    expect(selectFeaturedTopic({ topics, phase: null, history, todayISO: '2026-12-02', rotationDays: 90 })?.id).toBe('A');
  });
});

describe('Topic performance', () => {
  it('participation rate = participants ÷ viewers', () => {
    expect(participationRate({ viewers: 40, participants: 10, pollVotes: 8, posts: 3, replies: 2, reactions: 5, reports: 0 })).toBe(25);
    expect(participationRate({ viewers: 0, participants: 0, pollVotes: 0, posts: 0, replies: 0, reactions: 0, reports: 0 })).toBeNull();
    expect(participationRate(undefined)).toBeNull();
  });
});
