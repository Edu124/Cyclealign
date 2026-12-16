import {
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { phaseToShare } from '@/lib/communityPrivacy';
import { phaseReliability, resolveMode } from '@/lib/adaptive/mode';
import { selectFeaturedTopic, weekKey } from '@/lib/talk/selectTopic';
import {
  DEFAULT_TALK_SETTINGS,
  fetchIsCommunityAdmin,
  fetchNewRepliesToMine,
  fetchTalkSettings,
  trackTalkEvent,
  type TalkSettings,
} from '@/lib/talk/api';
import { useTalkPrefs } from '@/lib/stores/useTalkPrefs';
import { RepliesSheet } from '@/components/community/RepliesSheet';
import { TopicsAdminSheet } from '@/components/community/TopicsAdminSheet';
import { CommunityTermsGate } from '@/components/community/CommunityTermsGate';
import { useEffect, useState } from 'react';
import { useLocalSearchParams } from 'expo-router';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { TabScreen } from '@/components/ui';
import { GuideButton } from '@/components/guide/GuideButton';
import { useAutoGuide } from '@/lib/guides/useGuides';
import type { GuideId } from '@/lib/guides/content';
import { DopamineMenuCard } from '@/components/community/DopamineMenuCard';
import { WeeklyTopicCard } from '@/components/community/WeeklyTopicCard';
import { PostCard } from '@/components/community/PostCard';
import { PostComposer } from '@/components/community/PostComposer';
import { BlogListCard } from '@/components/community/BlogListCard';
import { PartnerSyncCard } from '@/components/circle/PartnerSyncCard';
import { usePrediction } from '@/lib/hooks/usePrediction';
import { useAppStore } from '@/lib/stores/useAppStore';
import { useCommunity } from '@/lib/stores/useCommunity';
import { useModeration } from '@/lib/stores/useModeration';
import * as communityLib from '@/lib/community';
import { isSupabaseConfigured } from '@/lib/supabase';
import { todayISO } from '@/lib/dates';
import { dash } from '@/theme';
import type { CommunityPost, ReactionType } from '@/types/models';

type Tab = 'community' | 'blog' | 'shop' | 'partner';

export default function Circle() {
  const profile = useAppStore((s) => s.profile);
  const prediction = usePrediction();
  const cycleLogs = useAppStore((s) => s.cycleLogs);
  const {
    posts, topics, topic, completedIds, loading,
    loadAll, addPost, optimisticToggleReaction, toggleDopamineItem, setTopic, bumpReplyCount,
  } = useCommunity();
  const talkHistory = useTalkPrefs((s) => s.history);
  const recordFeatured = useTalkPrefs((s) => s.recordFeatured);
  const viewedOn = useTalkPrefs((s) => s.viewedOn);
  const recordView = useTalkPrefs((s) => s.recordView);
  const [repliesFor, setRepliesFor] = useState<CommunityPost | null>(null);
  const [topicsAdminOpen, setTopicsAdminOpen] = useState(false);
  const [isAdminServer, setIsAdmin] = useState(false);
  // Developer preview of the admin tools (?talkAdmin=1) — never in a release
  // build, and the server still re-checks admin rights on every action.
  const { talkAdmin, tab } = useLocalSearchParams<{ talkAdmin?: string; tab?: string }>();
  const isAdmin = isAdminServer || (__DEV__ && talkAdmin === '1');
  const [talkSettings, setTalkSettings] = useState<TalkSettings>(DEFAULT_TALK_SETTINGS);
  const [newReplies, setNewReplies] = useState<{ postId: string; count: number }[]>([]);
  const repliesSeenAt = useTalkPrefs((s) => s.repliesSeenAt);
  // Apple 1.2: the community (incl. anonymous posting) is used only after
  // agreeing to the Terms of Use (EULA) with zero tolerance for abuse.
  const termsAcceptedAt = useTalkPrefs((s) => s.termsAcceptedAt);
  const markRepliesSeen = useTalkPrefs((s) => s.markRepliesSeen);

  const [activeTab, setActiveTab] = useState<Tab>('community');
  const guideForTab: Record<Tab, GuideId> = {
    community: 'circle-talk',
    blog: 'circle-blog',
    shop: 'circle-shop',
    partner: 'circle-partner',
  };
  // Each sub-tab explains itself the first time it is opened.
  useAutoGuide('circle-talk', activeTab === 'community');
  useAutoGuide('circle-blog', activeTab === 'blog');
  useAutoGuide('circle-shop', activeTab === 'shop');
  useAutoGuide('circle-partner', activeTab === 'partner');
  // Opened from the Partner sharing card / reminder: land on the Partner tab.
  useEffect(() => {
    if (tab === 'partner') setActiveTab('partner');
  }, [tab]);
  const [composerOpen, setComposerOpen] = useState(false);
  const [replyToTopic, setReplyToTopic] = useState(false);

  const today = todayISO();
  const mode = resolveMode(profile);
  const regular = mode === 'regular';
  // The phase only exists for regular users with a logged cycle. Never invent one.
  const ownPhase = regular ? prediction?.currentPhase ?? null : null;
  // Reading content (the shop, the dopamine menu) still needs *a* key; irregular
  // users get the neutral picks instead of a made-up phase.
  const phaseKey = ownPhase ?? 'follicular';
  // Talk only personalises on a phase it can trust: regular logs, not overdue.
  // Otherwise (no data, irregular, changing, overdue) it uses all-phases topics.
  // An admin can pause phase personalisation for everyone (Talk settings).
  const talkPhase =
    talkSettings.phasePersonalization &&
    ownPhase && prediction && !prediction.isOverdue && phaseReliability(profile, cycleLogs) === 'reliable'
      ? ownPhase
      : null;

  useEffect(() => {
    loadAll(phaseKey, today);
  }, [phaseKey, today]);

  useEffect(() => {
    fetchIsCommunityAdmin().then(setIsAdmin);
    fetchTalkSettings().then(setTalkSettings);
  }, []);

  // "New replies to your posts" — the in-app reply notification.
  useEffect(() => {
    if (!isSupabaseConfigured || activeTab !== 'community') return;
    fetchNewRepliesToMine(repliesSeenAt).then(setNewReplies, () => {});
  }, [activeTab, repliesSeenAt, posts.length]);
  const newReplyTotal = newReplies.reduce((n, r) => n + r.count, 0);

  function openNewReplies() {
    const first = newReplies[0];
    markRepliesSeen(new Date().toISOString());
    setNewReplies([]);
    const post = first ? posts.find((p) => p.id === first.postId) : undefined;
    if (post) setRepliesFor(post);
  }

  // This week's featured discussion for her (pinned > this week's pick > a new pick).
  useEffect(() => {
    if (!isSupabaseConfigured) return;
    const featured = selectFeaturedTopic({
      topics,
      phase: talkPhase,
      history: talkHistory,
      todayISO: today,
      rotationDays: talkSettings.rotationDays,
    });
    setTopic(featured);
    if (featured) recordFeatured({ topicId: featured.id, weekKey: weekKey(today), shownOn: today });
  }, [topics, talkPhase, today, talkSettings.rotationDays]);

  // One view per topic per day, for the team's participation numbers.
  useEffect(() => {
    if (activeTab !== 'community' || !topic || viewedOn[topic.id] === today) return;
    recordView(topic.id, today);
    trackTalkEvent('topic_view', topic.id);
  }, [activeTab, topic?.id, today]);

  // Hidden users' posts never render on this device (guideline 1.2).
  const blockedUserIds = useModeration((s) => s.blockedUserIds);
  const visiblePosts = posts.filter((p) => !blockedUserIds.includes(p.userId));

  // Answers to this week's question sit under the card; everything else,
  // including answers to earlier topics, stays in the community feed.
  const topicPosts = topic ? visiblePosts.filter((p) => p.topicId === topic.id) : [];
  const feedPosts  = visiblePosts.filter((p) => !topic || p.topicId !== topic.id);
  const openReplies = isSupabaseConfigured ? (p: CommunityPost) => setRepliesFor(p) : undefined;
  const removePost = (id: string) => useCommunity.setState((st) => ({ posts: st.posts.filter((p) => p.id !== id) }));

  async function handlePost(content: string, anonymous: boolean, toTopic: boolean, sharePhase: boolean) {
    const topicId = toTopic ? (topic?.id ?? undefined) : undefined;
    // Nothing about her cycle goes on a post unless she switched it on for this post.
    const sharedPhase = phaseToShare({ optedIn: sharePhase, mode, phase: ownPhase });
    if (isSupabaseConfigured) {
      const newPost = await communityLib.createPost({
        content, isAnonymous: anonymous, topicId, phaseKey: sharedPhase ?? undefined,
      });
      if (newPost) {
        addPost(newPost);
        trackTalkEvent('post', topicId);
      }
    } else {
      const demoPost: CommunityPost = {
        id: `local-${Date.now()}`,
        userId: 'local',
        topicId: topicId ?? null,
        content,
        isAnonymous: anonymous,
        phaseKey: sharedPhase,
        cycleDay: null,
        displayName: anonymous ? 'Anonymous' : (profile?.name ?? 'You'),
        createdAt: new Date().toISOString(),
        reactions: { felt_this: 0, sending_energy: 0, inspiring: 0 },
        myReaction: null,
      };
      addPost(demoPost);
    }
  }



  function openComposer(replyMode: boolean) {
    setReplyToTopic(replyMode);
    setComposerOpen(true);
  }

  return (
    <TabScreen gradient={[dash.bg, dash.bg]} contentStyle={styles.content}>
      {/* Header */}
      <Animated.View entering={FadeInDown.duration(400)} style={styles.headerRow}>
        <View>
          <Text style={styles.heading}>Circle</Text>
          <Text style={styles.subheading}>Your community</Text>
        </View>
        <View style={styles.headerActions}>
          <GuideButton id={guideForTab[activeTab]} />
          {activeTab === 'community' && isAdmin && (
            <TouchableOpacity
              style={styles.adminBtn}
              onPress={() => setTopicsAdminOpen(true)}
              activeOpacity={0.8}
              accessibilityLabel="Manage Talk topics"
            >
              <Text style={styles.adminBtnText}>Topics</Text>
            </TouchableOpacity>
          )}
          {activeTab === 'community' && (
            <TouchableOpacity style={styles.composeBtn} onPress={() => openComposer(false)} activeOpacity={0.8} accessibilityLabel="Write a post">
              <Text style={styles.composeBtnText}>✏️</Text>
            </TouchableOpacity>
          )}
        </View>
      </Animated.View>

      {/* Top tab switcher */}
      <Animated.View entering={FadeInDown.delay(40).duration(400)} style={styles.tabSwitcher}>
        <TouchableOpacity
          style={[styles.tabBtn, activeTab === 'community' && styles.tabBtnActive]}
          onPress={() => setActiveTab('community')}
          activeOpacity={0.8}
        >
          <Text style={[styles.tabBtnText, activeTab === 'community' && styles.tabBtnTextActive]} numberOfLines={1}>
            💬 Talk
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.tabBtn, activeTab === 'blog' && styles.tabBtnActive]}
          onPress={() => setActiveTab('blog')}
          activeOpacity={0.8}
        >
          <Text style={[styles.tabBtnText, activeTab === 'blog' && styles.tabBtnTextActive]} numberOfLines={1}>
            📰 Blog
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.tabBtn, activeTab === 'shop' && styles.tabBtnActive]}
          onPress={() => setActiveTab('shop')}
          activeOpacity={0.8}
        >
          <Text style={[styles.tabBtnText, activeTab === 'shop' && styles.tabBtnTextActive]} numberOfLines={1}>
            🛍️ Shop
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.tabBtn, activeTab === 'partner' && styles.tabBtnActive]}
          onPress={() => setActiveTab('partner')}
          activeOpacity={0.8}
        >
          <Text style={[styles.tabBtnText, activeTab === 'partner' && styles.tabBtnTextActive]} numberOfLines={1}>
            💛 Partner
          </Text>
        </TouchableOpacity>
      </Animated.View>

      {/* ── COMMUNITY TAB ── */}
      {activeTab === 'community' && !termsAcceptedAt && (
        <CommunityTermsGate onDecline={() => setActiveTab('blog')} />
      )}
      {activeTab === 'community' && !!termsAcceptedAt && (
        <>
          {/* In-app reply notification: someone answered one of her posts */}
          {newReplyTotal > 0 && (
            <TouchableOpacity
              style={styles.newReplies}
              onPress={openNewReplies}
              activeOpacity={0.85}
              accessibilityRole="button"
              accessibilityLabel={`${newReplyTotal} new ${newReplyTotal === 1 ? 'reply' : 'replies'} to your posts. Open.`}
            >
              <Text style={styles.newRepliesEmoji}>💬</Text>
              <Text style={styles.newRepliesText}>
                {newReplyTotal} new {newReplyTotal === 1 ? 'reply' : 'replies'} to your {newReplies.length === 1 ? 'post' : 'posts'}
              </Text>
              <Text style={styles.newRepliesOpen}>Open →</Text>
            </TouchableOpacity>
          )}

          {/* Weekly Topic */}
          {topic && (
            <Animated.View entering={FadeInDown.delay(80).duration(400)}>
              <WeeklyTopicCard
                topic={topic}
                replyCount={topicPosts.length}
                onReply={() => openComposer(true)}
              />
            </Animated.View>
          )}

          {/* Topic replies */}
          {topicPosts.length > 0 && (
            <Animated.View entering={FadeInDown.delay(120).duration(400)}>
              <Text style={styles.sectionLabel}>Voices on this week's topic</Text>
              {topicPosts.map((post, i) => (
                <PostCard
                  key={post.id}
                  post={post}
                  index={i}
                  onReact={(id: string, r: ReactionType) => optimisticToggleReaction(id, r)}
                  onOpenReplies={openReplies}
                  isAdmin={isAdmin}
                  onModerated={removePost}
                />
              ))}
            </Animated.View>
          )}

          {/* Community feed */}
          <Animated.View entering={FadeInDown.delay(160).duration(400)}>
            <View style={styles.feedHeader}>
              <Text style={styles.sectionLabel}>Community</Text>
              <TouchableOpacity onPress={() => openComposer(false)}>
                <Text style={styles.feedCta}>Share something →</Text>
              </TouchableOpacity>
            </View>
          </Animated.View>

          {feedPosts.length === 0 ? (
            <Animated.View entering={FadeInDown.delay(200).duration(400)} style={styles.empty}>
              <Text style={styles.emptyEmoji}>🌿</Text>
              <Text style={styles.emptyText}>
                {topic
                  ? "This is a space to be heard, not judged. Answer this week's question above, or share something on your mind."
                  : 'Be the first to share something with the community.'}
              </Text>
            </Animated.View>
          ) : (
            feedPosts.map((post, i) => (
              <PostCard
                key={post.id}
                post={post}
                index={i}
                onReact={(id: string, r: ReactionType) => optimisticToggleReaction(id, r)}
                onOpenReplies={openReplies}
                showTopic
                isAdmin={isAdmin}
                onModerated={removePost}
              />
            ))
          )}
        </>
      )}

      {/* ── BLOG TAB ── */}
      {activeTab === 'blog' && (
        <Animated.View entering={FadeInDown.delay(60).duration(400)} style={{ gap: 12 }}>
          <Text style={styles.sectionLabel}>From the founder</Text>
          <BlogListCard />
        </Animated.View>
      )}

      {/* ── SHOP TAB ── */}
      {activeTab === 'shop' && (
        <Animated.View entering={FadeInDown.delay(60).duration(400)}>
          <DopamineMenuCard phaseKey={phaseKey} neutral={!ownPhase} />
        </Animated.View>
      )}

      {/* ── PARTNER TAB ── */}
      {activeTab === 'partner' && (
        <Animated.View entering={FadeInDown.delay(60).duration(400)}>
          <PartnerSyncCard />
        </Animated.View>
      )}

      {/* Post Composer — conditionally mounted, not just visibility-toggled:
          an always-mounted <Modal> can be left stuck open/behind on some
          platforms even after `visible` flips false. */}
      {composerOpen && (
        <PostComposer
          visible
          onClose={() => setComposerOpen(false)}
          onSubmit={handlePost}
          sharablePhase={ownPhase}
          activeTopic={topic}
          defaultReplyToTopic={replyToTopic}
        />
      )}

      {repliesFor && (
        <RepliesSheet
          post={repliesFor}
          isAdmin={isAdmin}
          onClose={() => setRepliesFor(null)}
          onReplied={() => bumpReplyCount(repliesFor.id)}
        />
      )}

      {topicsAdminOpen && (
        <TopicsAdminSheet
          onClose={() => setTopicsAdminOpen(false)}
          onChanged={() => {
            loadAll(phaseKey, today);
            fetchTalkSettings().then(setTalkSettings);
          }}
        />
      )}

    </TabScreen>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 18, gap: 16 },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  heading: { fontSize: 28, fontWeight: '800', color: dash.ink, letterSpacing: -0.5 },
  subheading: { fontSize: 13, color: dash.inkSoft, marginTop: 2 },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  adminBtn: { backgroundColor: '#F0ECEA', paddingHorizontal: 12, paddingVertical: 7, borderRadius: 20 },
  adminBtnText: { fontSize: 13, fontWeight: '600', color: dash.inkSoft },
  composeBtn: { backgroundColor: dash.sage, width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  composeBtnText: { fontSize: 16 },

  // Top tab switcher
  tabSwitcher: {
    flexDirection: 'row',
    backgroundColor: '#F0ECEA',
    borderRadius: 14,
    padding: 4,
    gap: 4,
  },
  tabBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 11,
    alignItems: 'center',
  },
  tabBtnActive: {
    backgroundColor: dash.card,
    shadowColor: '#2E2A26',
    shadowOpacity: 0.08,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  tabBtnText: { fontSize: 13, fontWeight: '600', color: dash.muted },
  tabBtnTextActive: { color: dash.ink, fontWeight: '700' },

  newReplies: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#EFF5E9',
    borderColor: '#A8C293',
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  newRepliesEmoji: { fontSize: 18 },
  newRepliesText: { flex: 1, fontSize: 14, fontWeight: '700', color: dash.ink },
  newRepliesOpen: { fontSize: 13.5, fontWeight: '800', color: dash.sageDeep },
  sectionLabel: {
    fontSize: 13, fontWeight: '700', color: dash.inkSoft,
    textTransform: 'uppercase', letterSpacing: 0.6, marginBottom: 4,
  },
  feedHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  feedCta: { fontSize: 13, color: dash.sage, fontWeight: '600' },
  empty: { alignItems: 'center', paddingVertical: 32, gap: 8 },
  emptyEmoji: { fontSize: 32 },
  emptyText: { fontSize: 14, color: dash.muted, textAlign: 'center' },

  // Admin modal
});
