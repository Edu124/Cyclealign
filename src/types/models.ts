export type Gender = 'female' | 'male' | 'non_binary' | 'prefer_not_to_say';

export type PhaseKey = 'menstrual' | 'follicular' | 'ovulation' | 'luteal';

export interface Profile {
  id: string;
  name: string;
  email?: string;
  gender: Gender;
  birthDate: string; // ISO date (yyyy-mm-dd)
  avgCycleLength: number; // days
  avgPeriodLength: number; // days
  /** Life-context role — changes display copy only, never logic. */
  role?: string;
  /** How predictable her cycles are (self-reported). Absent = existing user, regular experience. */
  cycleRegularity?: CycleRegularity;
  /** User-provided context, NOT a diagnosis. Absent = existing user, regular experience. */
  healthContext?: HealthContext;
  /** Optional self-reported recent cycle-length range, e.g. '29-35' or 'varies'. */
  cycleLengthRange?: string;
  /**
   * How she answered "How long is your usual cycle?". Only 'known' means
   * avgCycleLength is her number; for 'varies' / 'unsure' it is just the
   * engine's working default and is never shown or treated as hers.
   * Absent = existing user (answered with a number before this existed).
   */
  cycleLengthPreference?: RhythmPreference;
  /** Same, for "How long does your period usually last?" and avgPeriodLength. */
  periodDurationPreference?: RhythmPreference;
  /** 'partner' = joined with an invite code to support someone; never tracks a cycle. Absent = main user. */
  accountType?: 'main' | 'partner';
  createdAt?: string;
}

export type RhythmPreference = 'known' | 'varies' | 'unsure';

export type CycleRegularity = 'REGULAR' | 'VARIABLE' | 'IRREGULAR' | 'CHANGING' | 'UNKNOWN';
export type HealthContext =
  | 'REGULAR'
  | 'PCOS'
  | 'IRREGULAR'
  | 'PERIMENOPAUSE'
  | 'POSTPARTUM'
  | 'OTHER'
  | 'UNKNOWN';

export interface CycleLog {
  id: string;
  userId: string;
  startDate: string; // ISO date (yyyy-mm-dd) — first day of period
  endDate?: string | null;
  notes?: string | null;
  createdAt?: string;
}

export interface DateRange {
  start: string; // ISO date
  end: string; // ISO date
}

export interface Prediction {
  dayOfCycle: number; // 1-based day within the current cycle
  cycleLength: number; // effective cycle length used for the math
  currentPhase: PhaseKey;
  nextPeriodStart: string; // ISO date
  daysUntilNextPeriod: number;
  ovulationDate: string; // ISO date
  fertileWindow: DateRange;
  periodWindow: DateRange; // current/most-recent period span
  /** True when today has passed the expected next period start and no new period has been logged. */
  isOverdue: boolean;
  /**
   * Days past the expected start with no new period logged (0 when not late).
   * While late (up to LATE_GRACE_DAYS) she stays in late luteal of the SAME
   * cycle — the app never pretends a new period has started.
   */
  daysLate?: number;
  /**
   * The real day count since her last logged period started (day 1 = that
   * day), never capped or rolled forward. This is what screens show as
   * "Day N", so changing her period date always changes it. dayOfCycle stays
   * the in-cycle position used for phase maths, rings and graphs.
   */
  actualDay?: number;
  /**
   * More than LATE_GRACE_DAYS past the expected period with nothing logged:
   * phase and future dates are a rolled-forward guess, so screens ask her to
   * update her period date and soften phase advice.
   */
  estimateStale?: boolean;
  /** Her recent completed cycles (2+), kept as a range — the estimate is never a guarantee. */
  cycleRange?: { min: number; max: number; typical: number; count: number };
}

export interface PhaseInfo {
  key: PhaseKey;
  title: string;
  subtitle: string;
  /** Inclusive day-of-cycle range [from, to] for the user's effective cycle. */
  range: [number, number];
}

// ── Community ──────────────────────────────────────────────────────────────

export type TopicPhaseTag = PhaseKey | 'all';
export type TopicFormat = 'text' | 'poll' | 'poll_text' | 'text_poll';

export interface WeeklyTopic {
  id: string;
  /** The featured question. */
  title: string;
  /** Short supporting line. */
  body: string | null;
  isActive: boolean;
  weekStart: string | null;
  createdAt: string;
  /** Talk v2 fields — absent on topics loaded from an older database. */
  code?: string | null;
  category?: string | null;
  phaseTags?: TopicPhaseTag[];
  format?: TopicFormat;
  pollOptions?: string[] | null;
  isPinned?: boolean;
  commentsEnabled?: boolean;
  allowAnonymous?: boolean;
}

export interface PostReply {
  id: string;
  postId: string;
  userId: string;
  content: string;
  isAnonymous: boolean;
  displayName: string;
  createdAt: string;
}

export type ReactionType = 'felt_this' | 'sending_energy' | 'inspiring';

export interface ReactionCounts {
  felt_this: number;
  sending_energy: number;
  inspiring: number;
}

export interface CommunityPost {
  id: string;
  userId: string;
  topicId: string | null;
  content: string;
  isAnonymous: boolean;
  phaseKey: PhaseKey | null;
  cycleDay: number | null;
  displayName: string;
  createdAt: string;
  reactions: ReactionCounts;
  myReaction: ReactionType | null;
  /** Number of visible replies. */
  replyCount?: number;
  /** The topic this post answers, when it isn't the one featured right now. */
  topicTitle?: string | null;
}

export interface DopamineItem {
  id: string;
  phaseKey: PhaseKey | 'all';
  label: string;
  emoji: string;
  durationMinutes: number;
  sortOrder: number;
}

export interface BlogPost {
  id: string;
  title: string;
  excerpt: string;
  body: string;
  emoji: string;
  accentColor: string;
  author: string;
  publishedAt: string;
  /** Optional issue label, e.g. "02 · WORKPLACE & SYSTEMS". */
  kicker?: string;
}

export interface DailyLog {
  dateISO: string;
  energy: number; // 1..5
  mood: string;
  win: string; // max 60 chars
  // Optional "more detail" check-in fields (progressive disclosure). All 1..5 unless noted.
  focus?: number;
  decisionConfidence?: number;
  sleepQuality?: number;
  sleepHours?: number;
  /** 1 = calm, 5 = very stressed. */
  stress?: number;
  /** User-selected symptom ids (see SYMPTOMS). User-reported, never attributed to hormones. */
  symptoms?: string[];
  /** none | spotting | light | medium | heavy */
  bleeding?: string;
}
