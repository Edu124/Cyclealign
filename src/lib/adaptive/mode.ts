import type { CycleLog, Profile } from '@/types/models';
import { cycleStats, effectiveCycleLength, LATE_GRACE_DAYS } from '@/lib/prediction/engine';
import { daysBetween, fromISODate, todayISO } from '@/lib/dates';
import { resolveModeFromAnswers } from '../../../supabase/functions/_shared/partnerDigest';
import type { AdaptiveMode } from './types';

/**
 * Routes a user to an engine. Anyone who has never answered the new
 * profile questions (every existing user) stays on the regular experience —
 * the adaptive layer is opt-in by answering, never forced.
 */
export function resolveMode(profile: Pick<Profile, 'cycleRegularity' | 'healthContext'> | null | undefined): AdaptiveMode {
  return resolveModeFromAnswers(profile?.cycleRegularity, profile?.healthContext);
}

/**
 * How much a calendar-phase estimate may influence recommendations.
 * 'reliable' = today's behaviour, 'partial' = a light nudge, 'none' = ignore.
 */
export type PhaseReliability = 'reliable' | 'partial' | 'none';

/** Days of difference between her recent cycles that count as "varies". */
export const VARIABLE_SPREAD_DAYS = 7;

export function phaseReliability(
  profile:
    | (Pick<Profile, 'cycleRegularity' | 'healthContext' | 'cycleLengthPreference'> & { avgCycleLength?: number })
    | null
    | undefined,
  cycleLogs: Pick<CycleLog, 'startDate'>[] = [],
  now: Date = new Date(),
): PhaseReliability {
  if (resolveMode(profile) !== 'regular') return 'none';
  if (profile?.cycleRegularity === 'VARIABLE') return 'partial';

  // Long overdue with nothing logged (more than LATE_GRACE_DAYS past the
  // expected period): today's phase is only a rolled-forward guess, so no
  // confident phase claims anywhere until she updates her period date.
  if (isEstimateStale(profile?.avgCycleLength, cycleLogs, now, profile?.cycleLengthPreference)) return 'partial';

  // Her real history outweighs any assumption: once there are two completed
  // cycles, cycles that differ by a week or more are treated as variable.
  const stats = cycleStats(cycleLogs);
  if (stats.typical !== null) return stats.spread >= VARIABLE_SPREAD_DAYS ? 'partial' : 'reliable';

  // Not enough history yet, and she told us her cycle varies or she isn't
  // sure: no confident phase claims until her own logs say otherwise.
  const pref = profile?.cycleLengthPreference;
  if (pref === 'varies' || pref === 'unsure') return 'partial';
  return 'reliable';
}

/** True when the app may show phase / ovulation language as context at all. */
export function mayShowPhase(mode: AdaptiveMode): boolean {
  return mode === 'regular';
}

/** Same rule as the engine's estimateStale, from the raw logs. */
export function isEstimateStale(
  avgCycleLength: number | undefined,
  cycleLogs: Pick<CycleLog, 'startDate'>[],
  now: Date = new Date(),
  preference?: Profile['cycleLengthPreference'] | null,
): boolean {
  const starts = cycleLogs.map((c) => c.startDate).filter(Boolean).sort();
  const last = starts[starts.length - 1];
  if (!last || !avgCycleLength) return false;
  const L = effectiveCycleLength(avgCycleLength, cycleLogs as CycleLog[], preference);
  const elapsed = daysBetween(fromISODate(last), fromISODate(todayISO(now)));
  return elapsed - L > LATE_GRACE_DAYS;
}
