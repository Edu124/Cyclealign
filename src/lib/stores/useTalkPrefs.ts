import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { TopicHistoryEntry } from '@/lib/talk/selectTopic';

interface TalkPrefsState {
  /** Topics featured to her, newest first — drives weekly cadence and rotation. */
  history: TopicHistoryEntry[];
  recordFeatured: (entry: TopicHistoryEntry) => void;
  /** She has read what "Anonymous" means. */
  anonExplained: boolean;
  setAnonExplained: () => void;
  /** Poll votes cast from this device (topicId → option), so a retry never double-submits. */
  votes: Record<string, number>;
  recordVote: (topicId: string, option: number) => void;
  forgetVote: (topicId: string) => void;
  /** Last day a topic view was logged, to count each view once a day. */
  viewedOn: Record<string, string>;
  recordView: (topicId: string, dateISO: string) => void;
  /** When she last looked at replies to her own posts (for the "new replies" alert). */
  repliesSeenAt: string | null;
  markRepliesSeen: (iso: string) => void;
  /** When she agreed to the Terms of Use (EULA) / community rules. */
  termsAcceptedAt: string | null;
  acceptTerms: () => void;
  reset: () => void;
}

export const useTalkPrefs = create<TalkPrefsState>()(
  persist(
    (set) => ({
      history: [],
      recordFeatured: (entry) =>
        set((s) =>
          s.history.some((h) => h.weekKey === entry.weekKey && h.topicId === entry.topicId)
            ? s
            : { history: [entry, ...s.history.filter((h) => h.weekKey !== entry.weekKey)].slice(0, 80) },
        ),
      anonExplained: false,
      setAnonExplained: () => set({ anonExplained: true }),
      votes: {},
      recordVote: (topicId, option) => set((s) => ({ votes: { ...s.votes, [topicId]: option } })),
      forgetVote: (topicId) =>
        set((s) => {
          const { [topicId]: _gone, ...rest } = s.votes;
          return { votes: rest };
        }),
      viewedOn: {},
      recordView: (topicId, dateISO) => set((s) => ({ viewedOn: { ...s.viewedOn, [topicId]: dateISO } })),
      repliesSeenAt: null,
      markRepliesSeen: (iso) => set({ repliesSeenAt: iso }),
      termsAcceptedAt: null,
      acceptTerms: () => set({ termsAcceptedAt: new Date().toISOString() }),
      reset: () =>
        set({ history: [], anonExplained: false, votes: {}, viewedOn: {}, repliesSeenAt: null, termsAcceptedAt: null }),
    }),
    { name: 'cyclealign-talk', storage: createJSONStorage(() => AsyncStorage) },
  ),
);
