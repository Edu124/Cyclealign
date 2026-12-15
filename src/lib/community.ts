import { supabase, isSupabaseConfigured } from './supabase';
import { COMMUNITY_SHARE_PHASE_COLUMN } from '@/lib/communityPrivacy';
import { readFeed } from '@/lib/talk/feedSource';
import type { CommunityPost, DopamineItem, ReactionType, WeeklyTopic } from '@/types/models';

export async function fetchActiveTopic(): Promise<WeeklyTopic | null> {
  if (!isSupabaseConfigured) return null;
  const { data } = await supabase
    .from('community_topics')
    .select('*')
    .eq('is_active', true)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!data) return null;
  return {
    id: data.id,
    title: data.title,
    body: data.body,
    isActive: data.is_active,
    weekStart: data.week_start,
    createdAt: data.created_at,
  };
}

export async function fetchPosts(topicId?: string): Promise<CommunityPost[]> {
  if (!isSupabaseConfigured) return [];
  const { data: posts } = await readFeed<any[]>('posts', (source) => {
    let query = supabase
      .from(source)
      .select('id, user_id, topic_id, content, is_anonymous, phase_key, created_at')
      .order('created_at', { ascending: false })
      .limit(60);
    if (topicId) query = query.eq('topic_id', topicId);
    return query;
  });
  if (!posts || posts.length === 0) return [];

  const postIds = posts.map((p) => p.id);
  const { data: reactions } = await readFeed<any[]>('reactions', (source) =>
    supabase.from(source).select('post_id, reaction_type, user_id').in('post_id', postIds),
  );

  const { data: { user } } = await supabase.auth.getUser();
  const currentUserId = user?.id;

  // Reply counts (Talk v2 — empty on a database without the replies table).
  const replyCounts: Record<string, number> = {};
  const { data: replies } = await readFeed<any[]>('replies', (source) =>
    supabase.from(source).select('post_id').in('post_id', postIds),
  );
  (replies ?? []).forEach((r) => { replyCounts[r.post_id] = (replyCounts[r.post_id] ?? 0) + 1; });

  // The question each topic reply answered, so older answers stay readable in the feed.
  const topicIds = [...new Set(posts.map((p) => p.topic_id).filter(Boolean))] as string[];
  const topicTitles: Record<string, string> = {};
  if (topicIds.length > 0) {
    const { data: topics } = await supabase.from('community_topics').select('id, title').in('id', topicIds);
    (topics ?? []).forEach((t) => { topicTitles[t.id] = t.title; });
  }

  // Fetch display names only for non-anonymous posts
  const namedUserIds = [...new Set(
    posts.filter((p) => !p.is_anonymous).map((p) => p.user_id)
  )];
  let nameMap: Record<string, string> = {};
  if (namedUserIds.length > 0) {
    const { data: profiles } = await supabase
      .from('profiles')
      .select('id, name')
      .in('id', namedUserIds);
    (profiles ?? []).forEach((p) => { nameMap[p.id] = p.name; });
  }

  return posts.map((p) => {
    const pr = reactions?.filter((r) => r.post_id === p.id) ?? [];
    const myReaction = (pr.find((r) => r.user_id === currentUserId)?.reaction_type ?? null) as ReactionType | null;
    return {
      id: p.id,
      userId: p.user_id,
      topicId: p.topic_id,
      content: p.content,
      isAnonymous: p.is_anonymous,
      phaseKey: p.phase_key,
      cycleDay: null, // never exposed — day of cycle is not shared in Community
      displayName: p.is_anonymous ? 'Anonymous' : (nameMap[p.user_id] ?? 'Member'),
      createdAt: p.created_at,
      reactions: {
        felt_this:      pr.filter((r) => r.reaction_type === 'felt_this').length,
        sending_energy: pr.filter((r) => r.reaction_type === 'sending_energy').length,
        inspiring:      pr.filter((r) => r.reaction_type === 'inspiring').length,
      },
      myReaction,
      replyCount: replyCounts[p.id] ?? 0,
      topicTitle: p.topic_id ? topicTitles[p.topic_id] ?? null : null,
    };
  });
}

export async function createPost(params: {
  content: string;
  isAnonymous: boolean;
  topicId?: string;
  /** Only set when she switched on "show my cycle phase" for this post. */
  phaseKey?: string;
}): Promise<CommunityPost | null> {
  if (!isSupabaseConfigured) return null;
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  const { data } = await supabase
    .from('community_posts')
    .insert({
      user_id:      user.id,
      topic_id:     params.topicId ?? null,
      content:      params.content,
      is_anonymous: params.isAnonymous,
      phase_key:    params.phaseKey ?? null,
      cycle_day:    null, // the day of her cycle is never shared
      ...(COMMUNITY_SHARE_PHASE_COLUMN ? { share_phase: !!params.phaseKey } : {}),
    })
    .select('id, user_id, topic_id, content, is_anonymous, phase_key, created_at')
    .single();
  if (!data) return null;

  let displayName = 'Anonymous';
  if (!params.isAnonymous) {
    const { data: profile } = await supabase
      .from('profiles').select('name').eq('id', user.id).single();
    displayName = profile?.name ?? 'Member';
  }

  return {
    id: data.id,
    userId: data.user_id,
    topicId: data.topic_id,
    content: data.content,
    isAnonymous: data.is_anonymous,
    phaseKey: data.phase_key,
    cycleDay: null,
    displayName,
    createdAt: data.created_at,
    reactions: { felt_this: 0, sending_energy: 0, inspiring: 0 },
    myReaction: null,
    replyCount: 0,
  };
}

export async function toggleReaction(postId: string, reactionType: ReactionType): Promise<void> {
  if (!isSupabaseConfigured) return;
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return;

  const { data: existing } = await supabase
    .from('post_reactions')
    .select('id, reaction_type')
    .eq('post_id', postId)
    .eq('user_id', user.id)
    .maybeSingle();

  if (existing) {
    if (existing.reaction_type === reactionType) {
      await supabase.from('post_reactions').delete().eq('id', existing.id);
    } else {
      await supabase.from('post_reactions').update({ reaction_type: reactionType }).eq('id', existing.id);
    }
  } else {
    await supabase.from('post_reactions').insert({
      post_id: postId, user_id: user.id, reaction_type: reactionType,
    });
  }
}

export async function fetchDopamineItems(phaseKey: string): Promise<DopamineItem[]> {
  if (!isSupabaseConfigured) return [];
  const { data } = await supabase
    .from('dopamine_items')
    .select('*')
    .in('phase_key', [phaseKey, 'all'])
    .eq('is_active', true)
    .order('sort_order');
  if (!data) return [];
  return data.map((d) => ({
    id: d.id,
    phaseKey: d.phase_key,
    label: d.label,
    emoji: d.emoji,
    durationMinutes: d.duration_minutes,
    sortOrder: d.sort_order,
  }));
}

export async function completeDopamineItem(itemId: string, date: string): Promise<void> {
  if (!isSupabaseConfigured) return;
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return;
  await supabase.from('dopamine_completions').upsert(
    { user_id: user.id, item_id: itemId, completed_date: date },
    { onConflict: 'user_id,item_id,completed_date' }
  );
}

export async function fetchTodayCompletions(date: string): Promise<string[]> {
  if (!isSupabaseConfigured) return [];
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return [];
  const { data } = await supabase
    .from('dopamine_completions')
    .select('item_id')
    .eq('user_id', user.id)
    .eq('completed_date', date);
  return (data ?? []).map((d) => d.item_id);
}

/**
 * An admin's own topic: shown to everyone as the pinned, all-phases discussion
 * (editorial override) until unpinned. Falls back to the pre-v2 single active
 * topic on an older database.
 */
export async function createTopic(title: string, body: string): Promise<void> {
  if (!isSupabaseConfigured) return;
  const weekStart = new Date().toISOString().split('T')[0];
  const { data, error } = await supabase
    .from('community_topics')
    .insert({
      title, body, week_start: weekStart, is_active: false,
      status: 'live', phase_tags: ['all'], format: 'text', category: 'Community',
    })
    .select('id')
    .single();
  if (!error && data) {
    await supabase.rpc('moderate_content', { p_type: 'topic', p_id: data.id, p_status: 'pin', p_note: 'created in app' });
    return;
  }
  await supabase.from('community_topics').update({ is_active: false }).eq('is_active', true);
  await supabase.from('community_topics').insert({ title, body, is_active: true, week_start: weekStart });
}
