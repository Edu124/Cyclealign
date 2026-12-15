import { Platform } from 'react-native';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { SchedulableTriggerInputTypes } from 'expo-notifications';
import { claimExtraSlot, installNotificationHandler } from '@/lib/notify/service';

/**
 * Awareness for Partner sharing: a one-time "New: Partner sharing" card on
 * Today (from day 3) and one reminder notification a week after she started,
 * only while she hasn't invited anyone. Remote switch: feature_flags.partnerIntro.
 */

const DAY = 86_400_000;
export const INTRO_CARD_AFTER_DAYS = 3;
export const NUDGE_AFTER_DAYS = 7;
const NUDGE_ID = 'pintro:1';

interface State {
  dismissedAt: number | null;
  /** She shared her code or is already connected — stop all awareness prompts. */
  invited: boolean;
  nudgeScheduled: boolean;
  dismiss: (now?: number) => void;
  setInvited: () => void;
  setNudgeScheduled: () => void;
  reset: () => void;
}

export const usePartnerIntro = create<State>()(
  persist(
    (set) => ({
      dismissedAt: null,
      invited: false,
      nudgeScheduled: false,
      dismiss: (now = Date.now()) => set({ dismissedAt: now }),
      setInvited: () => set({ invited: true }),
      setNudgeScheduled: () => set({ nudgeScheduled: true }),
      reset: () => set({ dismissedAt: null, invited: false, nudgeScheduled: false }),
    }),
    {
      name: 'cyclealign-partner-intro',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: ({ dismissedAt, invited, nudgeScheduled }) => ({ dismissedAt, invited, nudgeScheduled }),
    },
  ),
);

export function shouldShowIntroCard(input: {
  flagOn: boolean;
  firstSeenAt: number | null;
  dismissedAt: number | null;
  invited: boolean;
  isPartnerAccount: boolean;
  underage: boolean;
  now: number;
}): boolean {
  if (!input.flagOn || input.invited || input.dismissedAt || input.isPartnerAccount || input.underage) return false;
  if (!input.firstSeenAt) return false;
  return input.now - input.firstSeenAt >= INTRO_CARD_AFTER_DAYS * DAY;
}

/** When the one reminder goes out: a week after first use, at 7 pm, and never sooner than tomorrow. */
export function nudgeTime(firstSeenAt: number, now: number): Date {
  const at = new Date(Math.max(firstSeenAt + NUDGE_AFTER_DAYS * DAY, now + DAY));
  at.setHours(19, 0, 0, 0);
  return at;
}

export async function schedulePartnerNudge(firstSeenAt: number | null, now = Date.now()): Promise<void> {
  const s = usePartnerIntro.getState();
  if (!firstSeenAt || s.nudgeScheduled || s.invited) return;
  if (Platform.OS !== 'ios' && Platform.OS !== 'android') return;
  try {
    installNotificationHandler();
    if (!(await Notifications.getPermissionsAsync()).granted) return;
    const at = nudgeTime(firstSeenAt, now);
    s.setNudgeScheduled(); // once, even if the daily cap skips it
    if (!claimExtraSlot(at)) return;
    await Notifications.scheduleNotificationAsync({
      identifier: NUDGE_ID,
      content: {
        title: 'Let someone close to you lean in 💛',
        body: 'Partner sharing sends them a short daily note — never your logs. Tap to see how it works.',
        data: { partnerIntro: 1 },
      },
      trigger: { type: SchedulableTriggerInputTypes.DATE, date: at },
    });
  } catch {}
}

async function cancelNudge(): Promise<void> {
  if (Platform.OS !== 'ios' && Platform.OS !== 'android') return;
  try {
    await Notifications.cancelScheduledNotificationAsync(NUDGE_ID);
  } catch {}
}

/** She shared her code or connected: no more awareness prompts. */
export function markPartnerInvited(): void {
  if (usePartnerIntro.getState().invited) return;
  usePartnerIntro.getState().setInvited();
  cancelNudge();
}

export async function resetPartnerIntro(): Promise<void> {
  usePartnerIntro.getState().reset();
  await cancelNudge();
}
