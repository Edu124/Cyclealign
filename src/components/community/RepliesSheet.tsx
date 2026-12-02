import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { formatDistanceToNow } from 'date-fns';
import { router } from 'expo-router';
import { dash, spacing } from '@/theme';
import type { CommunityPost, PostReply } from '@/types/models';
import { createReply, fetchReplies, moderate, reportReply, trackTalkEvent } from '@/lib/talk/api';
import { useTalkPrefs } from '@/lib/stores/useTalkPrefs';
import { useModeration } from '@/lib/stores/useModeration';
import { ANONYMOUS_EXPLAINER } from './PostComposer';

interface Props {
  post: CommunityPost;
  isAdmin: boolean;
  onClose: () => void;
  onReplied: () => void;
}

const MAX = 500;

function timeAgo(iso: string): string {
  try {
    return formatDistanceToNow(new Date(iso), { addSuffix: true });
  } catch {
    return '';
  }
}

function confirmAsync(title: string, message: string, cta: string): Promise<boolean> {
  if (Platform.OS === 'web') return Promise.resolve(window.confirm(`${title}\n\n${message}`));
  return new Promise((resolve) =>
    Alert.alert(title, message, [
      { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
      { text: cta, style: 'destructive', onPress: () => resolve(true) },
    ]),
  );
}

export function RepliesSheet({ post, isAdmin, onClose, onReplied }: Props) {
  const [replies, setReplies] = useState<PostReply[] | null>(null);
  const [text, setText] = useState('');
  const [anonymous, setAnonymous] = useState(false);
  const [sending, setSending] = useState(false);
  const [reported, setReported] = useState<string[]>([]);
  const anonExplained = useTalkPrefs((s) => s.anonExplained);
  const setAnonExplained = useTalkPrefs((s) => s.setAnonExplained);
  const [showAnonInfo, setShowAnonInfo] = useState(false);
  const blockedUserIds = useModeration((s) => s.blockedUserIds);

  useEffect(() => {
    fetchReplies(post.id).then(setReplies);
  }, [post.id]);

  function toggleAnonymous(v: boolean) {
    setAnonymous(v);
    if (v && !anonExplained) {
      setShowAnonInfo(true);
      setAnonExplained();
    }
  }

  async function send() {
    if (!text.trim() || sending) return;
    setSending(true);
    const reply = await createReply(post.id, text.trim(), anonymous);
    setSending(false);
    if (!reply) return;
    setReplies((r) => [...(r ?? []), reply]);
    setText('');
    setAnonymous(false);
    trackTalkEvent('reply', post.topicId);
    onReplied();
  }

  async function report(reply: PostReply) {
    if (!(await confirmAsync('Report reply', 'Report this reply for the team to review?', 'Report'))) return;
    setReported((r) => [...r, reply.id]);
    reportReply(reply.id).catch(() => {});
    trackTalkEvent('report', post.topicId);
  }

  async function hide(reply: PostReply) {
    if (!(await confirmAsync('Hide reply', 'Hide this reply from the community? This is logged.', 'Hide'))) return;
    if (await moderate('reply', reply.id, 'hidden')) setReplies((r) => (r ?? []).filter((x) => x.id !== reply.id));
  }

  const visible = (replies ?? []).filter((r) => !blockedUserIds.includes(r.userId));

  return (
    <Modal visible animationType="slide" transparent onRequestClose={onClose}>
      <KeyboardAvoidingView style={styles.overlay} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <View style={styles.sheet}>
          <View style={styles.handle} />
          <View style={styles.header}>
            <Text style={styles.title} accessibilityRole="header">Replies</Text>
            <TouchableOpacity onPress={onClose} hitSlop={12} accessibilityLabel="Close replies">
              <Text style={styles.close}>✕</Text>
            </TouchableOpacity>
          </View>

          <ScrollView style={styles.list} contentContainerStyle={{ gap: 12, paddingBottom: 8 }} keyboardShouldPersistTaps="handled">
            <View style={styles.original}>
              <Text style={styles.originalAuthor}>{post.displayName}</Text>
              <Text style={styles.originalText}>{post.content}</Text>
            </View>

            {replies === null ? (
              <ActivityIndicator color={dash.sage} />
            ) : visible.length === 0 ? (
              <Text style={styles.empty}>No replies yet — be the first to respond kindly.</Text>
            ) : (
              visible.map((r) => (
                <View key={r.id} style={styles.reply}>
                  <View style={styles.replyHead}>
                    <Text style={styles.replyAuthor}>{r.displayName}</Text>
                    <Text style={styles.replyTime}>{timeAgo(r.createdAt)}</Text>
                    <View style={{ flex: 1 }} />
                    {isAdmin && (
                      <TouchableOpacity onPress={() => hide(r)} hitSlop={8} accessibilityLabel="Hide this reply">
                        <Text style={styles.action}>Hide</Text>
                      </TouchableOpacity>
                    )}
                    {reported.includes(r.id) ? (
                      <Text style={styles.reported}>Reported</Text>
                    ) : (
                      <TouchableOpacity onPress={() => report(r)} hitSlop={8} accessibilityLabel="Report this reply">
                        <Text style={styles.action}>Report</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                  <Text style={styles.replyText}>{r.content}</Text>
                </View>
              ))
            )}
          </ScrollView>

          {showAnonInfo && (
            <View style={styles.anonExplainer}>
              <Text style={styles.anonExplainerText}>{ANONYMOUS_EXPLAINER}</Text>
            </View>
          )}

          <View style={styles.composer}>
            <TextInput
              style={styles.input}
              value={text}
              onChangeText={setText}
              placeholder="Write a kind reply…"
              placeholderTextColor={dash.inkSoft}
              multiline
              maxLength={MAX}
              accessibilityLabel="Your reply"
            />
            <View style={styles.composerRow}>
              <View style={styles.anonRow}>
                <Text style={styles.anonLabel}>Anonymous</Text>
                <Switch
                  value={anonymous}
                  onValueChange={toggleAnonymous}
                  accessibilityLabel="Reply anonymously"
                  trackColor={{ false: dash.line, true: dash.sage + '88' }}
                  thumbColor={anonymous ? dash.sage : '#ccc'}
                />
                <TouchableOpacity onPress={() => setShowAnonInfo((v) => !v)} hitSlop={10} accessibilityLabel="What does anonymous mean?">
                  <Text style={styles.anonInfo}>ⓘ</Text>
                </TouchableOpacity>
              </View>
              <TouchableOpacity
                style={[styles.send, (!text.trim() || sending) && styles.sendDisabled]}
                onPress={send}
                disabled={!text.trim() || sending}
                accessibilityRole="button"
              >
                <Text style={styles.sendText}>{sending ? 'Sending…' : 'Reply'}</Text>
              </TouchableOpacity>
            </View>
            <Text style={styles.guidelines}>
              Be kind. No shaming, diagnosing or medical advice. Members are not clinicians — for health worries,
              please speak to a doctor or{' '}
              <Text
                style={styles.expertLink}
                accessibilityRole="link"
                onPress={() => {
                  onClose();
                  router.push('/talk-to-expert');
                }}
              >
                talk to an expert
              </Text>
              .
            </Text>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  expertLink: { color: dash.sageDeep, fontWeight: '700', textDecorationLine: 'underline' },
  overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.35)' },
  sheet: {
    backgroundColor: dash.card,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: '90%',
    paddingTop: spacing.lg,
    paddingHorizontal: spacing.xl,
    paddingBottom: Platform.OS === 'ios' ? 32 : spacing.lg,
    gap: 12,
  },
  handle: { width: 40, height: 4, borderRadius: 2, backgroundColor: dash.line, alignSelf: 'center' },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { fontSize: 17, fontWeight: '700', color: dash.ink },
  close: { fontSize: 16, color: dash.inkSoft },
  list: { flexGrow: 0 },
  original: { backgroundColor: '#F4F0EA', borderRadius: 14, padding: 12, gap: 4 },
  originalAuthor: { fontSize: 12, fontWeight: '700', color: dash.inkSoft },
  originalText: { fontSize: 14, color: dash.ink, lineHeight: 21 },
  empty: { fontSize: 13, color: dash.inkSoft, textAlign: 'center', paddingVertical: 12 },
  reply: { gap: 4, paddingBottom: 10, borderBottomWidth: 1, borderBottomColor: dash.line },
  replyHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  replyAuthor: { fontSize: 13, fontWeight: '700', color: dash.ink },
  replyTime: { fontSize: 11, color: dash.inkSoft },
  action: { fontSize: 12, fontWeight: '700', color: dash.inkSoft, paddingHorizontal: 4 },
  reported: { fontSize: 11, fontWeight: '700', color: '#9A4A26' },
  replyText: { fontSize: 14, color: dash.ink, lineHeight: 21 },
  anonExplainer: { backgroundColor: '#F4F0EA', borderRadius: 12, padding: 12 },
  anonExplainerText: { fontSize: 12.5, color: dash.ink, lineHeight: 18 },
  composer: { gap: 8 },
  input: {
    fontSize: 15,
    color: dash.ink,
    minHeight: 60,
    maxHeight: 120,
    backgroundColor: '#F9F6F1',
    borderRadius: 12,
    padding: 12,
    textAlignVertical: 'top',
  },
  composerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  anonRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  anonLabel: { fontSize: 13, color: dash.inkSoft },
  anonInfo: { fontSize: 16, color: dash.inkSoft },
  send: { backgroundColor: dash.sageDeep, paddingHorizontal: 22, paddingVertical: 11, borderRadius: 22, minHeight: 44, justifyContent: 'center' },
  sendDisabled: { backgroundColor: dash.line },
  sendText: { color: '#fff', fontWeight: '700', fontSize: 15 },
  guidelines: { fontSize: 11.5, color: dash.inkSoft, lineHeight: 16 },
});
