import { useCallback, useEffect } from 'react';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect } from 'expo-router';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { useFeatureFlags } from '@/lib/featureFlags';
import { useAppStore } from '@/lib/stores/useAppStore';
import { usePromptCoordinator } from '@/lib/stores/usePromptCoordinator';
import { GUIDES, Guide, GuideCard, GuideId, parseGuideOverrides } from './content';

interface State {
  /** Pages whose guide she has already seen (this device). */
  seen: Partial<Record<GuideId, true>>;
  /** Remote wording from app_content.page_guides (kept for offline). */
  overrides: Partial<Record<GuideId, GuideCard[]>>;
  /** The guide on screen right now (not persisted). */
  openId: GuideId | null;
  open: (id: GuideId) => void;
  close: () => void;
  resetSeen: () => void;
  setOverrides: (o: Partial<Record<GuideId, GuideCard[]>>) => void;
}

export const useGuides = create<State>()(
  persist(
    (set, get) => ({
      seen: {},
      overrides: {},
      openId: null,
      open: (id) => set({ openId: id }),
      close: () => {
        const id = get().openId;
        set({ openId: null, seen: id ? { ...get().seen, [id]: true } : get().seen });
      },
      resetSeen: () => set({ seen: {} }),
      setOverrides: (overrides) => set({ overrides }),
    }),
    {
      name: 'cyclealign-page-guides',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: ({ seen, overrides }) => ({ seen, overrides }),
    },
  ),
);

export function guideFor(id: GuideId, overrides: Partial<Record<GuideId, GuideCard[]>>): Guide {
  const base = GUIDES[id];
  return { title: base.title, cards: overrides[id] ?? base.cards };
}

/** Fetched once per app start; a missing row keeps the built-in wording. */
export async function refreshGuideOverrides(): Promise<void> {
  if (!isSupabaseConfigured) return;
  try {
    const { data } = await supabase.from('app_content').select('data').eq('key', 'page_guides').maybeSingle();
    useGuides.getState().setOverrides(parseGuideOverrides((data as { data?: unknown } | null)?.data));
  } catch {}
}

const AUTO_DELAY_MS = 900;

/**
 * Shows this page's guide automatically the first time she opens the page
 * (signed in, set up, nothing else on screen). Pass `active: false` to hold
 * it, e.g. for a Circle sub-tab that isn't selected.
 */
export function useAutoGuide(id: GuideId, active = true) {
  const enabled = useFeatureFlags((s) => s.pageGuides);
  const ready = useAppStore((s) => !!s.profile && s.onboardingComplete);
  const tryOpen = useCallback(() => {
    if (!enabled || !ready || !active) return undefined;
    const t = setTimeout(() => {
      const g = useGuides.getState();
      if (g.seen[id] || g.openId) return;
      if (usePromptCoordinator.getState().periodPromptOpen) return; // next visit
      g.open(id);
    }, AUTO_DELAY_MS);
    return () => clearTimeout(t);
  }, [id, enabled, ready, active]);
  useFocusEffect(tryOpen);
  // Also when `active` flips on while the page is already focused (sub-tabs).
  useEffect(() => (active ? tryOpen() : undefined), [active]);
}
