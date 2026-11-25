import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { SchedulableTriggerInputTypes } from 'expo-notifications';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { addDaysISO, todayISO } from '@/lib/dates';

// ── Support messages (used by Partner Home and the Circle partner card) ──────

export const SUGGESTED_MESSAGES = [
  'Thinking of you today 💛',
  "No need to explain anything — I've got you.",
  "Take it easy today, I'll handle dinner.",
  'Sending you a hug from here 🤍',
];

export const QUICK_REACTIONS: { emoji: string; message: string }[] = [
  { emoji: '💛', message: 'Thinking of you 💛' },
  { emoji: '🤗', message: 'Sending a hug 🤗' },
  { emoji: '🌸', message: 'Take it easy today 🌸' },
  { emoji: '✨', message: "You've got this ✨" },
];

export const MOOD_LABEL: Record<string, string> = {
  rough: '😣 Rough',
  low: '😕 Low',
  ok: '😐 Okay',
  good: '🙂 Good',
  great: '😄 Great',
};

// ── The partner sign-up draft ────────────────────────────────────────────────
// Kept on the device so an email confirmation (or an app restart) between
// "enter code" and "account created" never loses the code.

interface JoinState {
  code: string | null;
  name: string;
  set: (patch: Partial<Pick<JoinState, 'code' | 'name'>>) => void;
  clear: () => void;
}

export const usePartnerJoin = create<JoinState>()(
  persist(
    (set) => ({
      code: null,
      name: '',
      set: (patch) => set(patch),
      clear: () => set({ code: null, name: '' }),
    }),
    {
      name: 'cyclealign-partner-join',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: ({ code, name }) => ({ code, name }),
    },
  ),
);

export function normaliseCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
}

/** 18+ from a yyyy-mm-dd birth date. Unknown → null. */
export function isAdult(birthDate: string | null | undefined, now = new Date()): boolean | null {
  if (!birthDate || !/^\d{4}-\d{2}-\d{2}$/.test(birthDate)) return null;
  const [y, m, d] = birthDate.split('-').map(Number);
  const eighteenth = new Date(y + 18, m - 1, d);
  return eighteenth.getTime() <= now.getTime();
}

// ── Partner daily reminder (local, neutral wording) ─────────────────────────
// Real-time pushes from the server need push credentials in a store build;
// until then the partner's own phone reminds them once a day. The text never
// says anything about her cycle — the lock screen stays neutral.

const PREFIX = 'cap:';
const REMINDERS = [
  { title: 'A moment for her today', body: "Open CycleAlign to see how she's doing and today's tip." },
  { title: 'Check in with her', body: 'Her update for today is ready in CycleAlign.' },
  { title: 'Small support, big difference', body: 'See what might help her today.' },
];

const isSupported = Platform.OS === 'ios' || Platform.OS === 'android';

export function partnerReminderPlan(now: Date, hour: number, minute: number, days = 7): { id: string; at: Date; i: number }[] {
  const out: { id: string; at: Date; i: number }[] = [];
  const today = todayISO(now);
  for (let i = 0; i < days; i++) {
    const date = addDaysISO(today, i);
    const [y, m, d] = date.split('-').map(Number);
    const at = new Date(y, m - 1, d, hour, minute, 0, 0);
    if (at.getTime() > now.getTime()) out.push({ id: `${PREFIX}${date}`, at, i });
  }
  return out;
}

/** (Re)plans the next 7 daily reminders, or clears them when off. */
export async function syncPartnerReminders(enabled: boolean, hour: number, minute: number): Promise<void> {
  if (!isSupported) return;
  try {
    const existing = (await Notifications.getAllScheduledNotificationsAsync()).filter((r) =>
      r.identifier.startsWith(PREFIX),
    );
    await Promise.all(existing.map((r) => Notifications.cancelScheduledNotificationAsync(r.identifier)));
    if (!enabled || !(await Notifications.getPermissionsAsync()).granted) return;
    for (const r of partnerReminderPlan(new Date(), hour, minute)) {
      const copy = REMINDERS[(r.at.getDate() + r.i) % REMINDERS.length];
      await Notifications.scheduleNotificationAsync({
        identifier: r.id,
        content: { title: copy.title, body: copy.body, data: { cyclealignPartner: 1 } },
        trigger: { type: SchedulableTriggerInputTypes.DATE, date: r.at },
      });
    }
  } catch {}
}
