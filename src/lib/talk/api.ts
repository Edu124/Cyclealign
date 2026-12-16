import { supabase, isSupabaseConfigured } from '@/lib/supabase';
import type { PostReply, TopicFormat, TopicPhaseTag, WeeklyTopic } from '@/types/models';
import { fetchActiveTopic } from '@/lib/community';
import { isWithinWindow } from './selectTopic';
import { readFeed } from './feedSource';

/**
 * Live topics inside their window, and scheduled topics once their start time
 * has come (a scheduled topic without a start time waits until it is set).
 */
export function isFeaturable(t: { status: TopicStatus; startsAt: string | null; endsAt: string | null }, now: number): boolean {
  if (t.status === 'scheduled' && !t.startsAt) return false;
  if (t.status !== 'live' && t.status !== 'scheduled') return false;
  return isWithinWindow(t, now);
}

/** Talk v2 data access: topics, polls, replies, moderation and analytics. */

export type TopicStatus = 'draft' | 'in_review' | 'scheduled' | 'live' | 'paused' | 'archived';

export interface AdminTopic extends WeeklyTopic {
  status: TopicStatus;
  startsAt: string | null;
  endsAt: string | null;
}

function mapTopic(d: any): AdminTopic {
  const opts = Array.isArray(d.poll_options) ? (d.poll_options as unknown[]).filter((o) => typeof o === 'string') as string[] : null;
  return {
    id: d.id,
    title: d.title,
    body: d.body,
    isActive: !!d.is_active,
    weekStart: d.week_start ?? null,
    createdAt: d.created_at,
    code: d.topic_code ?? null,
    category: d.category ?? null,
    phaseTags: (Array.isArray(d.phase_tags) && d.phase_tags.length ? d.phase_tags : ['all']) as TopicPhaseTag[],
    format: (d.format ?? 'text') as TopicFormat,
    pollOptions: opts && opts.length >= 2 ? opts.slice(0, 5) : null,
    isPinned: !!d.is_pinned,
    commentsEnabled: d.comments_enabled !== false,
    allowAnonymous: d.allow_anonymous !== false,
    status: (d.status ?? 'live') as TopicStatus,
    startsAt: d.starts_at ?? null,
    endsAt: d.ends_at ?? null,
  };
}

/**
 * Topics that may be featured right now. On a database without Talk v2 the
 * single legacy active topic is used, treated as an "all phases" topic.
 */
export async function fetchTalkTopics(now: number = Date.now()): Promise<WeeklyTopic[]> {
  if (!isSupabaseConfigured) return [];
  const { data, error } = await supabase.from('community_topics').select('*').in('status', ['live', 'scheduled']);
  if (error) {
    const legacy = await fetchActiveTopic();
    return legacy ? [{ ...legacy, phaseTags: ['all'], format: 'text' }] : [];
  }
  return (data ?? []).map(mapTopic).filter((t) => isFeaturable(t, now));
}

export async function fetchAllTopicsForAdmin(): Promise<AdminTopic[]> {
  if (!isSupabaseConfigured) return [];
  const { data } = await supabase.from('community_topics').select('*').order('topic_code', { ascending: true, nullsFirst: false }).order('created_at', { ascending: false });
  return (data ?? []).map(mapTopic);
}

// ── Polls ─────────────────────────────────────────────────────────────────────

const isUuid = (id: string) => /^[0-9a-f-]{36}$/i.test(id);

export async function fetchMyVote(topicId: string): Promise<number | null> {
  if (!isSupabaseConfigured || !isUuid(topicId)) return null;
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  const { data } = await supabase
    .from('topic_poll_votes')
    .select('option_index')
    .eq('topic_id', topicId)
    .eq('user_id', user.id)
    .maybeSingle();
  return data ? (data.option_index as number) : null;
}

export type VoteResult = 'ok' | 'failed' | 'change_unavailable';

/**
 * Cast or CHANGE her vote (still one per account). Uses cast_poll_vote
 * (migration 0022). Until that migration is run, a first vote still works
 * through a plain insert; changing an existing vote reports
 * 'change_unavailable' instead of pretending it worked.
 */
export async function castPollVote(topicId: string, optionIndex: number, changing = false): Promise<VoteResult> {
  if (!isSupabaseConfigured || !isUuid(topicId)) return 'failed';
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return 'failed';
  const rpc = await supabase.rpc('cast_poll_vote', { p_topic: topicId, p_option: optionIndex });
  if (!rpc.error) return 'ok';
  const missing = rpc.error.code === 'PGRST202' || rpc.error.code === '42883';
  if (!missing) return 'failed';
  if (changing) return 'change_unavailable';
  const { error } = await supabase
    .from('topic_poll_votes')
    .insert({ topic_id: topicId, user_id: user.id, option_index: optionIndex });
  return !error || error.code === '23505' ? 'ok' : 'failed';
}

/** Aggregate counts per option — the server only returns them once she has voted. */
export async function fetchPollResults(topicId: string, optionCount: number): Promise<number[] | null> {
  if (!isSupabaseConfigured || !isUuid(topicId)) return null;
  const { data, error } = await supabase.rpc('topic_poll_results', { p_topic: topicId });
  if (error || !Array.isArray(data)) return null;
  const counts = new Array(optionCount).fill(0);
  for (const row of data as { option_index: number; votes: number }[]) {
    if (row.option_index >= 0 && row.option_index < optionCount) counts[row.option_index] = Number(row.votes);
  }
  return counts;
}

// ── Replies ───────────────────────────────────────────────────────────────────

export async function fetchReplies(postId: string): Promise<PostReply[]> {
  if (!isSupabaseConfigured || !isUuid(postId)) return [];
  const { data } = await readFeed<any[]>('replies', (source) =>
    supabase
      .from(source)
      .select('id, post_id, user_id, content, is_anonymous, created_at')
      .eq('post_id', postId)
      .order('created_at', { ascending: true })
      .limit(100),
  );
  const rows = data ?? [];
  const named = [...new Set(rows.filter((r) => !r.is_anonymous).map((r) => r.user_id))];
  const names: Record<string, string> = {};
  if (named.length) {
    const { data: profiles } = await supabase.from('profiles').select('id, name').in('id', named);
    (profiles ?? []).forEach((p) => { names[p.id] = p.name; });
  }
  return rows.map((r) => ({
    id: r.id,
    postId: r.post_id,
    userId: r.user_id,
    content: r.content,
    isAnonymous: r.is_anonymous,
    displayName: r.is_anonymous ? 'Anonymous' : names[r.user_id] ?? 'Member',
    createdAt: r.created_at,
  }));
}

export async function createReply(postId: string, content: string, isAnonymous: boolean): Promise<PostReply | null> {
  if (!isSupabaseConfigured || !isUuid(postId)) return null;
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  const { data } = await supabase
    .from('post_replies')
    .insert({ post_id: postId, user_id: user.id, content, is_anonymous: isAnonymous })
    .select('id, post_id, user_id, content, is_anonymous, created_at')
    .single();
  if (!data) return null;
  let displayName = 'Anonymous';
  if (!isAnonymous) {
    const { data: profile } = await supabase.from('profiles').select('name').eq('id', user.id).maybeSingle();
    displayName = profile?.name ?? 'Member';
  }
  return {
    id: data.id, postId: data.post_id, userId: data.user_id, content: data.content,
    isAnonymous: data.is_anonymous, displayName, createdAt: data.created_at,
  };
}

export async function reportReply(replyId: string, reason = 'inappropriate'): Promise<void> {
  if (!isSupabaseConfigured || !isUuid(replyId)) return;
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return;
  await supabase.from('reply_reports').upsert(
    { reply_id: replyId, reporter_id: user.id, reason },
    { onConflict: 'reply_id,reporter_id' },
  );
}

// ── Moderation (admins; every action is written to an audit log) ─────────────

export async function moderate(
  type: 'post' | 'reply' | 'topic',
  id: string,
  status: string,
  note?: string,
): Promise<boolean> {
  if (!isSupabaseConfigured || !isUuid(id)) return false;
  const { error } = await supabase.rpc('moderate_content', { p_type: type, p_id: id, p_status: status, p_note: note ?? null });
  return !error;
}

// ── Analytics: engagement events only — never health data ────────────────────

export type TalkEvent = 'topic_view' | 'poll_vote' | 'post' | 'reply' | 'reaction' | 'report';

export async function trackTalkEvent(event: TalkEvent, topicId?: string | null): Promise<void> {
  if (!isSupabaseConfigured) return;
  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    await supabase.from('talk_events').insert({
      user_id: user.id,
      event,
      topic_id: topicId && isUuid(topicId) ? topicId : null,
    });
  } catch {
    // Analytics must never get in the way.
  }
}

/** Whether the signed-in member is a community admin (the server re-checks on every admin action). */
export async function fetchIsCommunityAdmin(): Promise<boolean> {
  if (!isSupabaseConfigured) return false;
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return false;
  const { data } = await supabase.from('profiles').select('is_admin').eq('id', user.id).maybeSingle();
  return data?.is_admin === true;
}

// ── Moderation queue (admins): reported posts and replies still to review ────

export interface QueueItem {
  type: 'post' | 'reply';
  id: string;
  content: string;
  authorId: string;
  authorName: string;
  isAnonymous: boolean;
  createdAt: string;
  reports: number;
  reasons: string[];
  lastReportAt: string;
  /** Earlier posts/replies by the same author that were hidden or removed. */
  priorActions: number;
}

type ReportRow = { target: string; reason: string; created_at: string };

/**
 * Open = still visible AND reported after the last moderator decision on it.
 * Once a moderator keeps, hides or removes an item it leaves the queue (until
 * someone reports it again).
 */
export function openQueueItems(
  items: Omit<QueueItem, 'reports' | 'reasons' | 'lastReportAt' | 'priorActions'>[],
  statusById: Record<string, string>,
  reports: ReportRow[],
  lastActionAt: Record<string, string>,
  priorByAuthor: Record<string, number>,
): QueueItem[] {
  const grouped = new Map<string, ReportRow[]>();
  reports.forEach((r) => grouped.set(r.target, [...(grouped.get(r.target) ?? []), r]));
  return items
    .map((it) => {
      const rs = grouped.get(it.id) ?? [];
      const last = rs.reduce((m, r) => (r.created_at > m ? r.created_at : m), '');
      return {
        ...it,
        reports: rs.length,
        reasons: [...new Set(rs.map((r) => r.reason))],
        lastReportAt: last,
        priorActions: priorByAuthor[it.authorId] ?? 0,
      };
    })
    .filter((it) => it.reports > 0 && statusById[it.id] === 'visible' && (!lastActionAt[it.id] || lastActionAt[it.id] < it.lastReportAt))
    .sort((a, b) => b.reports - a.reports || b.lastReportAt.localeCompare(a.lastReportAt));
}

export async function fetchModerationQueue(): Promise<QueueItem[]> {
  if (!isSupabaseConfigured) return [];
  const [{ data: pr }, { data: rr }] = await Promise.all([
    supabase.from('post_reports').select('post_id, reason, created_at').order('created_at', { ascending: false }).limit(500),
    supabase.from('reply_reports').select('reply_id, reason, created_at').order('created_at', { ascending: false }).limit(500),
  ]);
  const postIds = [...new Set((pr ?? []).map((r) => r.post_id).filter(Boolean))] as string[];
  const replyIds = [...new Set((rr ?? []).map((r) => r.reply_id).filter(Boolean))] as string[];
  if (!postIds.length && !replyIds.length) return [];

  const [{ data: posts }, { data: replies }, { data: actions }] = await Promise.all([
    postIds.length
      ? supabase.from('community_posts').select('id, user_id, content, is_anonymous, created_at, status').in('id', postIds)
      : Promise.resolve({ data: [] as any[] }),
    replyIds.length
      ? supabase.from('post_replies').select('id, user_id, content, is_anonymous, created_at, status').in('id', replyIds)
      : Promise.resolve({ data: [] as any[] }),
    supabase.from('moderation_actions').select('target_id, created_at').in('target_id', [...postIds, ...replyIds]),
  ]);

  const statusById: Record<string, string> = {};
  const authors = new Set<string>();
  const base: Omit<QueueItem, 'reports' | 'reasons' | 'lastReportAt' | 'priorActions'>[] = [];
  for (const p of posts ?? []) {
    statusById[p.id] = p.status ?? 'visible';
    authors.add(p.user_id);
    base.push({ type: 'post', id: p.id, content: p.content, authorId: p.user_id, authorName: 'Member', isAnonymous: p.is_anonymous, createdAt: p.created_at });
  }
  for (const r of replies ?? []) {
    statusById[r.id] = r.status ?? 'visible';
    authors.add(r.user_id);
    base.push({ type: 'reply', id: r.id, content: r.content, authorId: r.user_id, authorName: 'Member', isAnonymous: r.is_anonymous, createdAt: r.created_at });
  }

  const lastActionAt: Record<string, string> = {};
  (actions ?? []).forEach((a) => {
    if (!lastActionAt[a.target_id] || a.created_at > lastActionAt[a.target_id]) lastActionAt[a.target_id] = a.created_at;
  });

  // Repeat-offender signal: the author's other hidden / removed content.
  const authorIds = [...authors];
  const priorByAuthor: Record<string, number> = {};
  const names: Record<string, string> = {};
  if (authorIds.length) {
    const [{ data: hp }, { data: hr }, { data: profiles }] = await Promise.all([
      supabase.from('community_posts').select('user_id').in('user_id', authorIds).in('status', ['hidden', 'removed']),
      supabase.from('post_replies').select('user_id').in('user_id', authorIds).in('status', ['hidden', 'removed']),
      supabase.from('profiles').select('id, name').in('id', authorIds),
    ]);
    [...(hp ?? []), ...(hr ?? [])].forEach((x) => { priorByAuthor[x.user_id] = (priorByAuthor[x.user_id] ?? 0) + 1; });
    (profiles ?? []).forEach((p) => { names[p.id] = p.name; });
  }
  base.forEach((b) => { b.authorName = names[b.authorId] ?? 'Member'; });

  const reports: ReportRow[] = [
    ...(pr ?? []).map((r) => ({ target: r.post_id as string, reason: r.reason as string, created_at: r.created_at as string })),
    ...(rr ?? []).map((r) => ({ target: r.reply_id as string, reason: r.reason as string, created_at: r.created_at as string })),
  ];
  return openQueueItems(base, statusById, reports, lastActionAt, priorByAuthor);
}

// ── Talk settings (editorial controls, changeable in the app) ────────────────

export interface TalkSettings {
  /** false = everyone gets all-phases topics (editorial pause of personalisation). */
  phasePersonalization: boolean;
  /** Days before the same question can be featured to someone again (60–90). */
  rotationDays: number;
}

export const DEFAULT_TALK_SETTINGS: TalkSettings = { phasePersonalization: true, rotationDays: 75 };

export function parseTalkSettings(raw: unknown): TalkSettings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const days = typeof r.rotationDays === 'number' ? Math.round(r.rotationDays) : DEFAULT_TALK_SETTINGS.rotationDays;
  return {
    phasePersonalization: typeof r.phasePersonalization === 'boolean' ? r.phasePersonalization : true,
    rotationDays: Math.min(90, Math.max(60, days)),
  };
}

export async function fetchTalkSettings(): Promise<TalkSettings> {
  if (!isSupabaseConfigured) return DEFAULT_TALK_SETTINGS;
  try {
    const { data } = await supabase.from('app_content').select('data').eq('key', 'talk_settings').maybeSingle();
    return parseTalkSettings((data as { data?: unknown } | null)?.data);
  } catch {
    return DEFAULT_TALK_SETTINGS;
  }
}

export async function saveTalkSettings(settings: TalkSettings): Promise<boolean> {
  if (!isSupabaseConfigured) return false;
  const { error } = await supabase
    .from('app_content')
    .update({ data: parseTalkSettings(settings) })
    .eq('key', 'talk_settings');
  return !error;
}

// ── Topic performance (admins) ───────────────────────────────────────────────

export interface TopicStats {
  viewers: number;
  participants: number;
  pollVotes: number;
  posts: number;
  replies: number;
  reactions: number;
  reports: number;
}

export async function fetchTopicStats(): Promise<Record<string, TopicStats>> {
  if (!isSupabaseConfigured) return {};
  const { data } = await supabase.from('talk_topic_stats').select('*');
  const out: Record<string, TopicStats> = {};
  (data ?? []).forEach((r: any) => {
    if (!r.topic_id) return;
    out[r.topic_id] = {
      viewers: Number(r.viewers) || 0,
      participants: Number(r.participants) || 0,
      pollVotes: Number(r.poll_votes) || 0,
      posts: Number(r.posts) || 0,
      replies: Number(r.replies) || 0,
      reactions: Number(r.reactions) || 0,
      reports: Number(r.reports) || 0,
    };
  });
  return out;
}

/** Participation rate = people who voted, posted or replied ÷ people who saw it. */
export function participationRate(s: TopicStats | undefined): number | null {
  if (!s || s.viewers === 0) return null;
  return Math.round((Math.min(s.participants, s.viewers) / s.viewers) * 100);
}

// ── Topic editor (admins): create and edit without an app release ────────────

export interface TopicDraft {
  id?: string;
  title: string;
  body: string;
  category: string;
  phaseTags: TopicPhaseTag[];
  format: TopicFormat;
  pollOptions: string[];
  status: TopicStatus;
  startsAt: string | null;
  endsAt: string | null;
  commentsEnabled: boolean;
  allowAnonymous: boolean;
  pinned: boolean;
}

/** Problems that stop a topic from being saved (empty = fine). */
export function validateTopicDraft(d: TopicDraft): string[] {
  const errors: string[] = [];
  if (!d.title.trim()) errors.push('Write the question.');
  if (d.title.trim().length > 160) errors.push('Keep the question under 160 characters.');
  if (d.phaseTags.length === 0) errors.push('Choose at least one phase tag (or All phases).');
  if (d.format !== 'text') {
    const opts = d.pollOptions.map((o) => o.trim()).filter(Boolean);
    if (opts.length < 2 || opts.length > 5) errors.push('Polls need 2 to 5 options.');
    if (opts.some((o) => o.length > 40)) errors.push('Keep each poll option short (under 40 characters).');
  }
  if (d.status === 'scheduled' && !d.startsAt) errors.push('Scheduled topics need a start date.');
  if (d.startsAt && d.endsAt && d.endsAt <= d.startsAt) errors.push('The end date must be after the start date.');
  return errors;
}

/** Saves a topic; status changes and pins go through moderate_content so they are logged. */
export async function saveTopic(d: TopicDraft): Promise<{ ok: boolean; error?: string }> {
  if (!isSupabaseConfigured) return { ok: false, error: 'Not available in demo mode.' };
  const errors = validateTopicDraft(d);
  if (errors.length) return { ok: false, error: errors[0] };
  const tags = d.phaseTags.includes('all') ? ['all'] : d.phaseTags;
  const row = {
    title: d.title.trim(),
    body: d.body.trim() || null,
    category: d.category.trim() || null,
    phase_tags: tags,
    format: d.format,
    poll_options: d.format === 'text' ? null : d.pollOptions.map((o) => o.trim()).filter(Boolean),
    starts_at: d.startsAt,
    ends_at: d.endsAt,
    comments_enabled: d.commentsEnabled,
    allow_anonymous: d.allowAnonymous,
  };
  let id = d.id;
  if (id) {
    const { error } = await supabase.from('community_topics').update(row).eq('id', id);
    if (error) return { ok: false, error: error.message };
  } else {
    const { data, error } = await supabase
      .from('community_topics')
      .insert({ ...row, status: 'draft', is_active: false, week_start: new Date().toISOString().slice(0, 10) })
      .select('id')
      .single();
    if (error || !data) return { ok: false, error: error?.message ?? 'Could not save.' };
    id = data.id as string;
  }
  await moderate('topic', id!, d.status, d.id ? 'edited in app' : 'created in app');
  await moderate('topic', id!, d.pinned ? 'pin' : 'unpin');
  return { ok: true };
}

// ── New replies to her own posts (in-app "reply notifications") ─────────────

export async function fetchNewRepliesToMine(sinceISO: string | null): Promise<{ postId: string; count: number }[]> {
  if (!isSupabaseConfigured) return [];
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return [];
  const { data: mine } = await supabase.from('community_posts').select('id').eq('user_id', user.id).limit(200);
  const ids = (mine ?? []).map((p) => p.id);
  if (!ids.length) return [];
  // Other people's anonymous replies arrive with user_id blanked (0021), so
  // "not mine" has to include null.
  const { data } = await readFeed<any[]>('replies', (source) => {
    let q = supabase
      .from(source)
      .select('post_id, created_at, user_id')
      .in('post_id', ids)
      .or(`user_id.is.null,user_id.neq.${user.id}`);
    if (sinceISO) q = q.gt('created_at', sinceISO);
    return q.limit(200);
  });
  const counts: Record<string, number> = {};
  (data ?? []).forEach((r) => {
    counts[r.post_id] = (counts[r.post_id] ?? 0) + 1;
  });
  return Object.entries(counts)
    .map(([postId, count]) => ({ postId, count }))
    .sort((a, b) => b.count - a.count);
}
