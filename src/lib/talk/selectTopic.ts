import type { PhaseKey, WeeklyTopic } from '@/types/models';

/**
 * Circle → Talk: which discussion to feature for this person this week.
 *
 *  1. An admin-pinned topic is shown to everyone (editorial override).
 *  2. One featured topic per week — it stays put for the whole week.
 *  3. With a reliable phase, topics tagged to that phase (or "all phases") are
 *     eligible and phase-tagged ones come first; with no / uncertain phase only
 *     "all phases" topics are used. Talk never needs cycle data.
 *  4. Rotation: nothing she was featured in the last ROTATION_DAYS, unless
 *     every eligible topic was — then the one she saw longest ago.
 *  5. Variety: not the same category twice in a row, and never two
 *     period-themed topics back to back.
 */

export const ROTATION_DAYS = 75;

export interface TopicHistoryEntry {
  topicId: string;
  weekKey: string;
  /** Local date (YYYY-MM-DD) it was first featured to her. */
  shownOn: string;
}

/** Monday (local) of the week containing `dateISO`, as YYYY-MM-DD. */
export function weekKey(dateISO: string): string {
  const [y, m, d] = dateISO.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  const dow = (date.getUTCDay() + 6) % 7; // Monday = 0
  date.setUTCDate(date.getUTCDate() - dow);
  return date.toISOString().slice(0, 10);
}

function daysBetweenISO(a: string, b: string): number {
  return Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86_400_000);
}

const tagsOf = (t: WeeklyTopic) => (t.phaseTags && t.phaseTags.length ? t.phaseTags : ['all']);
const isUniversal = (t: WeeklyTopic) => tagsOf(t).includes('all');
const isPeriodThemed = (t: WeeklyTopic) => tagsOf(t).includes('menstrual');

export function selectFeaturedTopic(input: {
  topics: WeeklyTopic[];
  /** Only pass a phase when it is reliable; null = universal topics only. */
  phase: PhaseKey | null;
  history: TopicHistoryEntry[];
  todayISO: string;
  /** Configurable in Talk settings (60–90); defaults to ROTATION_DAYS. */
  rotationDays?: number;
}): WeeklyTopic | null {
  const { topics, phase, history, todayISO } = input;
  const rotationDays = input.rotationDays ?? ROTATION_DAYS;
  if (topics.length === 0) return null;

  const pinned = topics.filter((t) => t.isPinned).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  if (pinned.length) return pinned[0];

  const thisWeek = weekKey(todayISO);
  const already = history.find((h) => h.weekKey === thisWeek);
  if (already) {
    const keep = topics.find((t) => t.id === already.topicId);
    if (keep) return keep;
  }

  const fitsPhase = (t: WeeklyTopic) => (phase ? tagsOf(t).includes(phase) : false);
  let pool = topics.filter((t) => isUniversal(t) || fitsPhase(t));
  if (pool.length === 0) pool = topics;

  const lastShown = new Map<string, string>();
  for (const h of history) {
    const prev = lastShown.get(h.topicId);
    if (!prev || h.shownOn > prev) lastShown.set(h.topicId, h.shownOn);
  }
  const fresh = pool.filter((t) => {
    const seen = lastShown.get(t.id);
    return !seen || daysBetweenISO(seen, todayISO) >= rotationDays;
  });
  let candidates = fresh.length ? fresh : [...pool].sort((a, b) => (lastShown.get(a.id) ?? '').localeCompare(lastShown.get(b.id) ?? ''));

  // Variety against what she saw last.
  const latest = [...history].sort((a, b) => b.shownOn.localeCompare(a.shownOn))[0];
  const previous = latest ? topics.find((t) => t.id === latest.topicId) : undefined;
  if (previous) {
    const varied = candidates.filter(
      (t) =>
        (!previous.category || t.category !== previous.category) &&
        !(isPeriodThemed(previous) && isPeriodThemed(t)),
    );
    if (varied.length) candidates = varied;
  }

  if (!fresh.length) return candidates[0];
  // Phase-tagged topics first when her phase is known, then the library order.
  const rank = (t: WeeklyTopic) => (fitsPhase(t) ? 0 : 1);
  return [...candidates].sort(
    (a, b) => rank(a) - rank(b) || (a.code ?? a.createdAt).localeCompare(b.code ?? b.createdAt),
  )[0];
}

/** Topic is live right now (start / end window, when set). */
export function isWithinWindow(t: { startsAt?: string | null; endsAt?: string | null }, now: number): boolean {
  if (t.startsAt && Date.parse(t.startsAt) > now) return false;
  if (t.endsAt && Date.parse(t.endsAt) <= now) return false;
  return true;
}
