import type { Prediction } from '@/types/models';

/**
 * What every screen says about "today" in her cycle, from one place:
 *  - day:  the real day count since her last logged period (Day 32, not a
 *          frozen Day 28 or a made-up Day 4 of a guessed new cycle);
 *  - note: why the number is past her usual length, or null when on track.
 */
export interface CycleStatus {
  day: number;
  kind: 'on_track' | 'due' | 'late' | 'stale';
  note: string | null;
}

export function cycleStatus(p: Prediction): CycleStatus {
  const day = p.actualDay ?? p.dayOfCycle;
  const late = p.daysLate ?? 0;
  if (p.estimateStale) {
    return {
      kind: 'stale',
      day,
      note: 'Your last period date may be out of date — tap ✎ to update it.',
    };
  }
  if (late > 0) {
    return {
      kind: 'late',
      day,
      note: `Period ${late} day${late === 1 ? '' : 's'} late — tap ✎ to log it when it starts.`,
    };
  }
  if (p.isOverdue) return { kind: 'due', day, note: 'Period expected today.' };
  return { kind: 'on_track', day, note: null };
}
