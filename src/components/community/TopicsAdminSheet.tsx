import { useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Platform, ScrollView, StyleSheet, Switch, Text, TouchableOpacity, View } from 'react-native';
import { dash, spacing } from '@/theme';
import {
  DEFAULT_TALK_SETTINGS,
  fetchAllTopicsForAdmin,
  fetchModerationQueue,
  fetchTalkSettings,
  fetchTopicStats,
  moderate,
  participationRate,
  saveTalkSettings,
  type AdminTopic,
  type QueueItem,
  type TalkSettings,
  type TopicStats,
} from '@/lib/talk/api';
import { TopicEditorSheet } from './TopicEditorSheet';

interface Props {
  onClose: () => void;
  /** Called after any change so the Talk screen reloads. */
  onChanged: () => void;
}

const STATUS_LABEL: Record<string, string> = {
  draft: 'Draft', in_review: 'In review', scheduled: 'Scheduled', live: 'Live', paused: 'Paused', archived: 'Archived',
};

const TAG_LABEL: Record<string, string> = {
  menstrual: 'Menstrual', follicular: 'Follicular', ovulation: 'Ovulatory window', luteal: 'Luteal', all: 'All phases',
};

/**
 * Admin-only: review the topic library and pin / pause / resume / archive
 * without an app release. Every action goes through moderate_content and is
 * written to the moderation audit log. To schedule, set a topic's status to
 * "scheduled" with starts_at (and optionally ends_at) in Supabase → Table Editor →
 * community_topics: it goes live by itself at that time. New library topics are
 * added there too — no app release needed.
 */
export function TopicsAdminSheet({ onClose, onChanged }: Props) {
  const [topics, setTopics] = useState<AdminTopic[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [tab, setTab] = useState<'topics' | 'reports'>('topics');
  const [queue, setQueue] = useState<QueueItem[] | null>(null);
  const [stats, setStats] = useState<Record<string, TopicStats>>({});
  const [settings, setSettings] = useState<TalkSettings>(DEFAULT_TALK_SETTINGS);
  const [settingsMsg, setSettingsMsg] = useState<string | null>(null);
  /** null = closed, 'new' = new topic, otherwise the topic being edited. */
  const [editing, setEditing] = useState<AdminTopic | 'new' | null>(null);

  const load = () => {
    fetchAllTopicsForAdmin().then(setTopics);
    fetchTopicStats().then(setStats, () => {});
  };
  const loadQueue = () => fetchModerationQueue().then(setQueue, () => setQueue([]));
  useEffect(() => {
    load();
    loadQueue();
    fetchTalkSettings().then(setSettings);
  }, []);

  async function updateSettings(patch: Partial<TalkSettings>) {
    const next = { ...settings, ...patch };
    setSettings(next);
    const ok = await saveTalkSettings(next);
    setSettingsMsg(ok ? 'Saved — applies the next time members open Talk.' : 'Could not save (run migration 0016, and check you are an admin).');
    if (ok) onChanged();
  }

  async function decide(item: QueueItem, status: 'visible' | 'hidden' | 'removed') {
    setBusy(item.id);
    const note = status === 'visible' ? 'reviewed: kept' : `reviewed: ${status}`;
    await moderate(item.type, item.id, status, note);
    await loadQueue();
    setBusy(null);
    if (status !== 'visible') onChanged();
  }

  async function act(t: AdminTopic, status: string) {
    setBusy(t.id);
    await moderate('topic', t.id, status);
    await load();
    setBusy(null);
    onChanged();
  }

  return (
    <Modal visible animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <Text style={styles.title} accessibilityRole="header">Talk topics</Text>
            <TouchableOpacity onPress={onClose} hitSlop={12} accessibilityLabel="Close">
              <Text style={styles.close}>✕</Text>
            </TouchableOpacity>
          </View>
          <Text style={styles.help}>
            One topic is featured to each member per week, matched to her phase when it's reliable, otherwise an all-phases topic. A pinned topic is shown to everyone. Every action here is logged.
          </Text>
          <View style={styles.tabs} accessibilityRole="tablist">
            {(['topics', 'reports'] as const).map((k) => (
              <TouchableOpacity
                key={k}
                style={[styles.tab, tab === k && styles.tabOn]}
                onPress={() => setTab(k)}
                accessibilityRole="tab"
                accessibilityState={{ selected: tab === k }}
              >
                <Text style={[styles.tabText, tab === k && styles.tabTextOn]}>
                  {k === 'topics' ? 'Topics' : `Reports${queue && queue.length ? ` (${queue.length})` : ''}`}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          {tab === 'reports' ? (
            <ScrollView contentContainerStyle={{ gap: 10, paddingBottom: 24 }}>
              {queue === null ? (
                <ActivityIndicator color={dash.sage} />
              ) : queue.length === 0 ? (
                <Text style={styles.help}>Nothing to review. Reported posts and replies appear here.</Text>
              ) : (
                queue.map((q) => (
                  <View key={q.id} style={[styles.row, q.priorActions > 0 && styles.rowWarn]}>
                    <View style={styles.rowHead}>
                      <Text style={styles.code}>{q.type === 'post' ? 'Post' : 'Reply'} · {new Date(q.createdAt).toLocaleDateString()}</Text>
                      <Text style={[styles.status, styles.notLive]}>Reported {q.reports}×</Text>
                    </View>
                    <Text style={styles.question}>{q.content}</Text>
                    <Text style={styles.meta}>
                      By {q.authorName}{q.isAnonymous ? ' (shown as Anonymous)' : ''} · {q.reasons.join(', ')}
                    </Text>
                    {q.priorActions > 0 && (
                      <Text style={styles.warn}>
                        Repeat: {q.priorActions} earlier {q.priorActions === 1 ? 'post was' : 'posts were'} hidden or removed for this author.
                      </Text>
                    )}
                    <View style={styles.actions}>
                      {busy === q.id ? (
                        <ActivityIndicator color={dash.sage} />
                      ) : (
                        <>
                          <Action label="Keep" onPress={() => decide(q, 'visible')} />
                          <Action label="Hide" onPress={() => decide(q, 'hidden')} />
                          <Action label="Remove" onPress={() => decide(q, 'removed')} />
                        </>
                      )}
                    </View>
                  </View>
                ))
              )}
            </ScrollView>
          ) : (
          <>
          <TouchableOpacity style={styles.newBtn} onPress={() => setEditing('new')} accessibilityRole="button">
            <Text style={styles.newBtnText}>+ New topic</Text>
          </TouchableOpacity>

          <View style={styles.settingsCard}>
            <View style={styles.settingRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.settingTitle}>Match topics to members' phase</Text>
                <Text style={styles.meta}>Off = everyone gets all-phases topics (pause personalisation).</Text>
              </View>
              <Switch
                value={settings.phasePersonalization}
                onValueChange={(v) => updateSettings({ phasePersonalization: v })}
                accessibilityLabel="Match topics to members' phase"
                trackColor={{ true: dash.sage, false: dash.line }}
                thumbColor="#FFFFFF"
              />
            </View>
            <Text style={styles.settingTitle}>Don't repeat a question for</Text>
            <View style={styles.actions}>
              {[60, 75, 90].map((d) => (
                <TouchableOpacity
                  key={d}
                  style={[styles.action, settings.rotationDays === d && styles.actionOn]}
                  onPress={() => updateSettings({ rotationDays: d })}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: settings.rotationDays === d }}
                >
                  <Text style={[styles.actionText, settings.rotationDays === d && styles.actionTextOn]}>{d} days</Text>
                </TouchableOpacity>
              ))}
            </View>
            {settingsMsg && <Text style={styles.meta}>{settingsMsg}</Text>}
          </View>

          <ScrollView contentContainerStyle={{ gap: 10, paddingBottom: 24 }}>
            {topics === null ? (
              <ActivityIndicator color={dash.sage} />
            ) : (
              topics.map((t) => (
                <View key={t.id} style={[styles.row, t.isPinned && styles.rowPinned]}>
                  <View style={styles.rowHead}>
                    <Text style={styles.code}>{t.code ?? 'Custom'}</Text>
                    <Text style={[styles.status, t.status === 'live' ? styles.live : styles.notLive]}>
                      {t.isPinned ? 'Pinned · ' : ''}{STATUS_LABEL[t.status] ?? t.status}
                    </Text>
                  </View>
                  <Text style={styles.question}>{t.title}</Text>
                  {t.body ? <Text style={styles.preview}>{t.body}</Text> : null}
                  {t.pollOptions?.length ? (
                    <Text style={styles.preview}>Poll: {t.pollOptions.join(' · ')}</Text>
                  ) : null}
                  {(t.startsAt || t.endsAt) && (
                    <Text style={styles.meta}>
                      {t.startsAt ? `Starts ${new Date(t.startsAt).toLocaleString()}` : ''}
                      {t.startsAt && t.endsAt ? ' · ' : ''}
                      {t.endsAt ? `Ends ${new Date(t.endsAt).toLocaleString()}` : ''}
                    </Text>
                  )}
                  <Text style={styles.meta}>
                    {[t.category, (t.phaseTags ?? []).map((p) => TAG_LABEL[p] ?? p).join(', '), t.format?.replace('_', ' + ')]
                      .filter(Boolean)
                      .join(' · ')}
                  </Text>
                  <StatsLine s={stats[t.id]} />
                  <View style={styles.actions}>
                    {busy === t.id ? (
                      <ActivityIndicator color={dash.sage} />
                    ) : (
                      <>
                        <Action label="Edit" onPress={() => setEditing(t)} />
                        {t.isPinned ? (
                          <Action label="Unpin" onPress={() => act(t, 'unpin')} />
                        ) : (
                          <Action label="Pin for everyone" onPress={() => act(t, 'pin')} />
                        )}
                        {t.status === 'live' ? (
                          <Action label="Pause" onPress={() => act(t, 'paused')} />
                        ) : (
                          <Action label="Make live" onPress={() => act(t, 'live')} />
                        )}
                        {t.status !== 'archived' && <Action label="Archive" onPress={() => act(t, 'archived')} />}
                      </>
                    )}
                  </View>
                </View>
              ))
            )}
          </ScrollView>
          </>
          )}
        </View>
      </View>
      {editing && (
        <TopicEditorSheet
          topic={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            load();
            onChanged();
          }}
        />
      )}
    </Modal>
  );
}

/** Views, participation, votes, posts, replies, reactions and reports for a topic. */
function StatsLine({ s }: { s?: TopicStats }) {
  if (!s || (s.viewers === 0 && s.posts === 0 && s.pollVotes === 0)) {
    return <Text style={styles.meta}>No activity yet</Text>;
  }
  const rate = participationRate(s);
  return (
    <Text style={styles.stats}>
      👀 {s.viewers} viewed{rate !== null ? ` · ${rate}% took part` : ''} · 🗳 {s.pollVotes} votes · ✍️ {s.posts} posts · 💬 {s.replies} replies · 💛 {s.reactions} reactions
      {s.reports ? ` · ⚑ ${s.reports} reports` : ''}
    </Text>
  );
}

function Action({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <TouchableOpacity style={styles.action} onPress={onPress} accessibilityRole="button" hitSlop={4}>
      <Text style={styles.actionText}>{label}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.35)' },
  sheet: {
    backgroundColor: dash.bg,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: '92%',
    padding: spacing.xl,
    paddingBottom: Platform.OS === 'ios' ? 32 : spacing.lg,
    gap: 10,
  },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { fontSize: 18, fontWeight: '800', color: dash.ink },
  close: { fontSize: 16, color: dash.inkSoft },
  help: { fontSize: 12.5, color: dash.inkSoft, lineHeight: 18 },
  newBtn: { backgroundColor: dash.sageDeep, borderRadius: 12, paddingVertical: 11, alignItems: 'center' },
  newBtnText: { color: '#fff', fontWeight: '800', fontSize: 13.5 },
  row: { backgroundColor: dash.card, borderRadius: 14, padding: 12, gap: 6, borderWidth: 1, borderColor: dash.line },
  rowPinned: { borderColor: dash.sageDeep },
  rowWarn: { borderColor: '#D9A23B' },
  stats: { fontSize: 12, color: dash.ink, lineHeight: 17 },
  settingsCard: { backgroundColor: dash.card, borderRadius: 14, padding: 12, gap: 8, borderWidth: 1, borderColor: dash.line },
  settingRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  settingTitle: { fontSize: 13.5, fontWeight: '700', color: dash.ink },
  actionOn: { backgroundColor: dash.sageDeep, borderColor: dash.sageDeep },
  actionTextOn: { color: '#FFFFFF' },
  warn: { fontSize: 12, fontWeight: '700', color: '#8A5A12' },
  tabs: { flexDirection: 'row', gap: 8 },
  tab: { flex: 1, borderRadius: 999, borderWidth: 1, borderColor: dash.line, paddingVertical: 8, alignItems: 'center' },
  tabOn: { backgroundColor: dash.sageDeep, borderColor: dash.sageDeep },
  tabText: { fontSize: 13.5, fontWeight: '700', color: dash.ink },
  tabTextOn: { color: '#FFFFFF' },
  rowHead: { flexDirection: 'row', justifyContent: 'space-between' },
  code: { fontSize: 12, fontWeight: '800', color: dash.inkSoft },
  status: { fontSize: 12, fontWeight: '800' },
  live: { color: dash.sageDeep },
  notLive: { color: '#9A4A26' },
  question: { fontSize: 14, fontWeight: '600', color: dash.ink, lineHeight: 20 },
  meta: { fontSize: 11.5, color: dash.inkSoft },
  preview: { fontSize: 12.5, color: dash.ink, lineHeight: 18 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 2 },
  action: { borderWidth: 1, borderColor: dash.line, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7 },
  actionText: { fontSize: 12.5, fontWeight: '700', color: dash.sageDeep },
});
