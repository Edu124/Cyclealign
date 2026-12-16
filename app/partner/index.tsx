import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  AppState,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import {
  acceptInvite,
  getMyLatestPartnerLink,
  partnerLeave,
  PHASE_LABEL,
  sendSupportPing,
  type PartnerLink,
} from '@/lib/partnerSync';
import {
  MOOD_LABEL,
  normaliseCode,
  QUICK_REACTIONS,
  SUGGESTED_MESSAGES,
  syncPartnerReminders,
  usePartnerJoin,
} from '@/lib/partner/partnerShared';
import { OUTLOOK_LABEL, type OutlookKind } from '../../supabase/functions/_shared/partnerDigest';
import { useAppStore } from '@/lib/stores/useAppStore';
import { useDailyLog } from '@/lib/stores/useDailyLog';
import { useNotificationPrefs } from '@/lib/stores/useNotificationPrefs';
import { useSession } from '@/lib/stores/useSession';
import { requestPushPermission } from '@/lib/notify/service';
import { signOut } from '@/lib/auth';
import { askTrackingOnce } from '@/lib/ads/meta';
import { deleteAccountData } from '@/lib/sync';
import { fromISODate } from '@/lib/dates';
import { dash, phaseBanner } from '@/theme';
import { fonts } from '@/theme/fonts';
import type { PhaseKey } from '@/types/models';
import { resetAccountScopedData } from '@/lib/accountReset';
import { GuideButton } from '@/components/guide/GuideButton';
import { useAutoGuide } from '@/lib/guides/useGuides';

const SAMPLE_LINK: PartnerLink = {
  id: 'preview',
  userId: 'preview-her',
  partnerUserId: 'preview-me',
  inviteCode: 'ABC234',
  status: 'active',
  sharePhase: true,
  shareToughDay: true,
  shareEnergyMood: true,
  sharedPhase: 'luteal',
  sharedToughDay: true,
  sharedMessage:
    "Her energy is winding down 🍂 and today feels heavier. Keep the evening calm, take one chore off her list and skip the big conversations.",
  sharedUpdatedAt: new Date(Date.now() - 2 * 3_600_000).toISOString(),
  sharerName: 'Priya',
  partnerName: 'Rahul',
  sharedEnergy: 2,
  sharedMood: 'low',
  sharedOutlook: (['winding', 'winding', 'period', 'period', 'period', 'period', 'rising'] as OutlookKind[]).map((kind, i) => {
    const d = new Date();
    d.setDate(d.getDate() + i + 1);
    return { date: d.toISOString().slice(0, 10), kind };
  }),
};

const OUTLOOK_COLOR: Record<OutlookKind, string> = {
  period: '#B04437',
  rising: '#C1801E',
  peak: '#557E38',
  steady: '#6E8B5E',
  winding: '#8A6FB0',
};

function confirm(title: string, message: string, ok: string): Promise<boolean> {
  if (Platform.OS === 'web') return Promise.resolve(window.confirm(`${title}\n\n${message}`));
  return new Promise((resolve) =>
    Alert.alert(title, message, [
      { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
      { text: ok, style: 'destructive', onPress: () => resolve(true) },
    ]),
  );
}

function relativeTime(iso: string): string {
  const min = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h ago`;
  return `${Math.floor(hr / 24)}d ago`;
}

/** Partner Home — the whole app for a partner account. Only what she shares. */
export default function PartnerHome() {
  useAutoGuide('partner-home');
  const profile = useAppStore((s) => s.profile);
  const { session } = useSession();
  const pending = usePartnerJoin();
  const reminder = useNotificationPrefs();
  const [link, setLink] = useState<PartnerLink | null | undefined>(undefined);
  const [refreshing, setRefreshing] = useState(false);
  const [codeInput, setCodeInput] = useState('');
  const [connectBusy, setConnectBusy] = useState(false);
  const [connectError, setConnectError] = useState<string | null>(null);
  const [composeOpen, setComposeOpen] = useState(false);
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);

  // Developer preview with sample data (?preview=1) — never in a release build.
  const { preview } = useLocalSearchParams<{ preview?: string }>();
  const isPreview = __DEV__ && preview === '1';

  const refresh = useCallback(async () => {
    setLink(isPreview ? SAMPLE_LINK : await getMyLatestPartnerLink());
  }, [isPreview]);

  // A code entered before the account existed (email confirmation): connect now.
  useEffect(() => {
    if (!session || !pending.code) return;
    acceptInvite(pending.code, pending.name || profile?.name).then((res) => {
      if (res.ok) pending.clear();
      else setConnectError(res.error ?? null);
      refresh();
    });
  }, [session?.user?.id, pending.code]);

  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, 30_000);
    const sub = AppState.addEventListener('change', (s) => s === 'active' && refresh());
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, [refresh]);

  // Daily reminder on the partner's phone (neutral wording, 9 AM by default).
  useEffect(() => {
    syncPartnerReminders(reminder.enabled === true && link?.status === 'active', reminder.dailyHour, reminder.dailyMinute);
  }, [reminder.enabled, reminder.dailyHour, reminder.dailyMinute, link?.status]);

  // iPhone: Apple's "Allow tracking?" once, after sign-up.
  useEffect(() => {
    if (isPreview) return;
    const t = setTimeout(askTrackingOnce, 3000);
    return () => clearTimeout(t);
  }, []);

  async function toggleReminder(v: boolean) {
    reminder.set({ enabled: v });
    if (v) await requestPushPermission();
  }

  async function connect() {
    const clean = normaliseCode(codeInput);
    if (clean.length !== 6) return;
    setConnectBusy(true);
    setConnectError(null);
    const res = await acceptInvite(clean, profile?.name);
    setConnectBusy(false);
    if (!res.ok) {
      setConnectError(res.error ?? 'Could not connect.');
      return;
    }
    setCodeInput('');
    refresh();
  }

  async function send(text: string) {
    if (!link || !text.trim()) return;
    setSending(true);
    const res = await sendSupportPing(link.id, link.userId, text.trim());
    setSending(false);
    if (!res.ok) {
      Alert.alert('Not sent', res.error ?? 'Please try again.');
      return;
    }
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    setComposeOpen(false);
    setMessage('');
    setSent(true);
    setTimeout(() => setSent(false), 2500);
  }

  async function leave() {
    if (!(await confirm('Disconnect?', "You'll stop seeing her updates. She can send you a new code later.", 'Disconnect'))) return;
    await partnerLeave();
    refresh();
  }

  async function doSignOut() {
    await resetAccountScopedData();
    await signOut();
    useAppStore.getState().reset();
    useDailyLog.getState().reset();
    router.replace('/onboarding/welcome');
  }

  async function deleteAccount() {
    if (!(await confirm('Delete your account?', 'This permanently removes your partner account and ends the connection. This cannot be undone.', 'Delete'))) return;
    await deleteAccountData().catch(() => {});
    await doSignOut();
  }

  const her = link?.sharerName || 'her';
  const Her = link?.sharerName || 'She';
  const active = link?.status === 'active';
  const phaseKey = (active ? link?.sharedPhase : null) as PhaseKey | null;
  const banner = phaseKey && phaseBanner[phaseKey] ? phaseBanner[phaseKey] : null;
  const outlook = active ? link?.sharedOutlook ?? [] : [];
  const hasUpdate = active && (link?.sharedMessage || banner || link?.sharedEnergy || link?.sharedMood);

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await refresh(); setRefreshing(false); }} />}
      >
        <Animated.View entering={FadeIn.duration(400)}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
            <Text style={[styles.hello, { flex: 1 }]}>Hi {profile?.name?.split(' ')[0] ?? 'there'} 👋</Text>
            <GuideButton id="partner-home" />
          </View>
          <Text style={styles.sub}>
            {active ? `Here's how ${her} is doing — only what she chooses to share.` : 'Supporting someone with CycleAlign'}
          </Text>
        </Animated.View>

        {link === undefined ? (
          <ActivityIndicator color={dash.sage} style={{ marginTop: 40 }} />
        ) : active ? (
          <>
            {/* How she's doing */}
            <Animated.View entering={FadeInDown.duration(400)} style={styles.card}>
              <View style={styles.rowBetween}>
                <Text style={styles.cardTitle}>How {her} is doing</Text>
                {link!.sharedUpdatedAt && <Text style={styles.updated}>Updated {relativeTime(link!.sharedUpdatedAt)}</Text>}
              </View>
              {banner && (
                <View style={[styles.phaseBadge, { backgroundColor: banner.bg }]}>
                  <Text style={[styles.phaseBadgeText, { color: banner.accent }]}>{PHASE_LABEL[phaseKey!] ?? phaseKey}</Text>
                </View>
              )}
              {link!.sharedMessage ? (
                <View style={[styles.bubble, link!.sharedToughDay && styles.bubbleTough]}>
                  {link!.sharedToughDay && <Text style={styles.toughLabel}>A tougher day — extra kindness helps</Text>}
                  <Text style={styles.bubbleText}>{link!.sharedMessage}</Text>
                </View>
              ) : null}
              {(link!.sharedEnergy || link!.sharedMood) && (
                <Text style={styles.logged}>
                  Today {link!.sharerName || 'she'} logged
                  {link!.sharedEnergy ? ` energy ${link!.sharedEnergy}/5` : ''}
                  {link!.sharedEnergy && link!.sharedMood ? ' ·' : ''}
                  {link!.sharedMood ? ` mood ${MOOD_LABEL[link!.sharedMood] ?? link!.sharedMood}` : ''}
                </Text>
              )}
              {!hasUpdate && (
                <View style={styles.emptyBox}>
                  <Text style={styles.empty}>{Her} hasn't shared an update yet.</Text>
                  <Text style={styles.emptyHint}>
                    Her short daily note appears here once she opens CycleAlign — it updates through the day. Depending
                    on what she chooses to share, you'll see how she's doing, a tip on how to help, and the days
                    coming up. Nothing is wrong if it's empty for now.
                  </Text>
                </View>
              )}
            </Animated.View>

            {/* Coming up */}
            {outlook.length > 0 && (
              <Animated.View entering={FadeInDown.delay(80).duration(400)} style={styles.card}>
                <Text style={styles.cardTitle}>Coming up</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                  {outlook.map((d) => {
                    const date = fromISODate(d.date);
                    return (
                      <View key={d.date} style={[styles.dayChip, { borderColor: `${OUTLOOK_COLOR[d.kind]}55` }]}>
                        <Text style={styles.dayName}>{date.toLocaleDateString('en-US', { weekday: 'short' })}</Text>
                        <Text style={styles.dayNum}>{date.getDate()}</Text>
                        <View style={[styles.dayDot, { backgroundColor: OUTLOOK_COLOR[d.kind] }]} />
                        <Text style={[styles.dayKind, { color: OUTLOOK_COLOR[d.kind] }]}>{OUTLOOK_LABEL[d.kind]}</Text>
                      </View>
                    );
                  })}
                </ScrollView>
                <Text style={styles.caption}>An estimate from her cycle history, not a certainty. How she actually feels comes first.</Text>
              </Animated.View>
            )}

            {/* Send support */}
            <Animated.View entering={FadeInDown.delay(140).duration(400)} style={styles.card}>
              <Text style={styles.cardTitle}>Send {her} some support</Text>
              <View style={styles.quickRow}>
                {QUICK_REACTIONS.map((r) => (
                  <TouchableOpacity
                    key={r.emoji}
                    style={styles.quickBtn}
                    disabled={sending}
                    onPress={() => send(r.message)}
                    accessibilityLabel={`Send: ${r.message}`}
                  >
                    <Text style={styles.quickEmoji}>{r.emoji}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              {sent ? (
                <Text style={styles.sentText}>💛 Sent — she'll see it when she opens CycleAlign</Text>
              ) : (
                <TouchableOpacity style={styles.primaryBtn} onPress={() => setComposeOpen(true)}>
                  <Text style={styles.primaryBtnText}>Write a message</Text>
                </TouchableOpacity>
              )}
            </Animated.View>
          </>
        ) : (
          /* Not connected, or sharing was turned off */
          <Animated.View entering={FadeInDown.duration(400)} style={styles.card}>
            <Text style={styles.cardTitle}>
              {link?.status === 'revoked'
                ? link.endedBy === 'partner'
                  ? 'You disconnected'
                  : `${Her} turned off sharing`
                : pending.code
                  ? 'Finishing your connection…'
                  : 'Not connected yet'}
            </Text>
            <Text style={styles.body}>
              {link?.status === 'revoked'
                ? `You're no longer seeing ${link.endedBy === 'partner' ? 'her' : her} updates. If she sends you a new invite code, enter it below.`
                : pending.code
                  ? 'Confirm your email if you were asked to, then come back here. We will connect you with her code automatically.'
                  : 'Ask her for her 6-character invite code (Circle → Invite your partner) and enter it here.'}
            </Text>
            <View style={styles.codeRow}>
              <TextInput
                style={styles.codeInput}
                value={codeInput}
                onChangeText={(t) => {
                  setCodeInput(normaliseCode(t));
                  setConnectError(null);
                }}
                placeholder="Code"
                placeholderTextColor={dash.muted}
                autoCapitalize="characters"
                accessibilityLabel="Invite code"
              />
              <TouchableOpacity
                style={[styles.connectBtn, (codeInput.length !== 6 || connectBusy) && { opacity: 0.5 }]}
                disabled={codeInput.length !== 6 || connectBusy}
                onPress={connect}
              >
                <Text style={styles.primaryBtnText}>{connectBusy ? '…' : 'Connect'}</Text>
              </TouchableOpacity>
            </View>
            {connectError && <Text style={styles.error}>{connectError}</Text>}
          </Animated.View>
        )}

        {/* Settings */}
        <View style={styles.card}>
          <View style={styles.rowBetween}>
            <View style={{ flex: 1 }}>
              <Text style={styles.settingTitle}>Daily reminder</Text>
              <Text style={styles.settingDesc}>A short nudge at 9 AM to check on her. Your lock screen never shows anything about her cycle.</Text>
            </View>
            <Switch
              value={reminder.enabled === true}
              onValueChange={toggleReminder}
              trackColor={{ true: dash.sage, false: dash.line }}
              thumbColor="#FFFFFF"
              accessibilityLabel="Daily reminder"
            />
          </View>
          <View style={styles.divider} />
          {active && (
            <Pressable onPress={leave} style={styles.linkRow}>
              <Text style={styles.linkText}>Disconnect from {her}</Text>
            </Pressable>
          )}
          <Pressable onPress={doSignOut} style={styles.linkRow}>
            <Text style={styles.linkText}>Sign out</Text>
          </Pressable>
          <Pressable onPress={deleteAccount} style={styles.linkRow}>
            <Text style={[styles.linkText, { color: '#B5472A' }]}>Delete my account</Text>
          </Pressable>
        </View>

        <Text style={styles.footnote}>
          You only see what she chooses to share — never her logs, notes or calendar — and she can stop sharing at any
          time. CycleAlign gives general wellness guidance, not medical advice.
        </Text>
      </ScrollView>

      <Modal visible={composeOpen} animationType="slide" transparent onRequestClose={() => setComposeOpen(false)}>
        <KeyboardAvoidingView style={styles.overlay} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
          <View style={styles.sheet}>
            <Text style={styles.cardTitle}>Send support</Text>
            {SUGGESTED_MESSAGES.map((m) => (
              <TouchableOpacity key={m} style={styles.suggestion} onPress={() => send(m)} disabled={sending}>
                <Text style={styles.suggestionText}>{m}</Text>
              </TouchableOpacity>
            ))}
            <TextInput
              style={styles.messageInput}
              placeholder="Or write your own…"
              placeholderTextColor={dash.muted}
              value={message}
              onChangeText={setMessage}
              multiline
              maxLength={200}
            />
            <View style={styles.rowBetween}>
              <TouchableOpacity onPress={() => setComposeOpen(false)}>
                <Text style={styles.cancel}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.connectBtn, (!message.trim() || sending) && { opacity: 0.5 }]}
                disabled={!message.trim() || sending}
                onPress={() => send(message)}
              >
                <Text style={styles.primaryBtnText}>{sending ? 'Sending…' : 'Send'}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: dash.bg },
  content: { padding: 18, gap: 16, paddingBottom: 48 },
  hello: { fontFamily: fonts.headingBold, fontSize: 28, color: dash.ink },
  sub: { fontSize: 14.5, color: dash.inkSoft, marginTop: 4, lineHeight: 20 },
  card: { backgroundColor: dash.card, borderRadius: 22, padding: 18, gap: 12, borderWidth: 1, borderColor: dash.line },
  cardTitle: { fontFamily: fonts.heading, fontSize: 19, color: dash.ink },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  updated: { fontSize: 12, color: dash.inkSoft },
  phaseBadge: { alignSelf: 'flex-start', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  phaseBadgeText: { fontSize: 13, fontWeight: '700' },
  bubble: { backgroundColor: '#F4F0EA', borderRadius: 16, padding: 14, gap: 6 },
  bubbleTough: { backgroundColor: '#FBEDE8' },
  toughLabel: { fontSize: 12, fontWeight: '800', color: '#B5472A' },
  bubbleText: { fontSize: 15, lineHeight: 22, color: dash.ink },
  logged: { fontSize: 13.5, color: dash.inkSoft },
  empty: { fontSize: 14, color: dash.inkSoft, fontWeight: '700' },
  emptyBox: { backgroundColor: '#F4F0EA', borderRadius: 12, padding: 12, gap: 4 },
  emptyHint: { fontSize: 13, color: dash.inkSoft, lineHeight: 19 },
  body: { fontSize: 14.5, color: dash.ink, lineHeight: 21 },
  dayChip: { width: 92, borderRadius: 14, borderWidth: 1, padding: 10, alignItems: 'center', gap: 3, backgroundColor: '#FFFFFF' },
  dayName: { fontSize: 12, color: dash.inkSoft, fontWeight: '600' },
  dayNum: { fontSize: 18, fontWeight: '800', color: dash.ink },
  dayDot: { width: 8, height: 8, borderRadius: 4, marginVertical: 2 },
  dayKind: { fontSize: 11, fontWeight: '700', textAlign: 'center' },
  caption: { fontSize: 12, color: dash.inkSoft, lineHeight: 17 },
  quickRow: { flexDirection: 'row', gap: 10 },
  quickBtn: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: '#F4F0EA',
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickEmoji: { fontSize: 24 },
  primaryBtn: { backgroundColor: dash.sageDeep, borderRadius: 14, paddingVertical: 13, alignItems: 'center' },
  primaryBtnText: { color: '#FFFFFF', fontWeight: '700', fontSize: 15 },
  sentText: { fontSize: 14, color: dash.sageDeep, fontWeight: '700' },
  codeRow: { flexDirection: 'row', gap: 10 },
  codeInput: {
    flex: 1,
    minWidth: 0,
    fontSize: 20,
    letterSpacing: 5,
    fontWeight: '800',
    color: dash.ink,
    borderWidth: 1,
    borderColor: dash.line,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: '#FFFFFF',
  },
  connectBtn: { flexShrink: 0, backgroundColor: dash.sageDeep, borderRadius: 12, paddingHorizontal: 18, justifyContent: 'center', paddingVertical: 10 },
  error: { fontSize: 13, color: '#B5472A', fontWeight: '600' },
  settingTitle: { fontSize: 15, fontWeight: '700', color: dash.ink },
  settingDesc: { fontSize: 13, color: dash.inkSoft, lineHeight: 18, marginTop: 3 },
  divider: { height: 1, backgroundColor: dash.line },
  linkRow: { paddingVertical: 6 },
  linkText: { fontSize: 14.5, fontWeight: '600', color: dash.ink },
  footnote: { fontSize: 12, color: dash.inkSoft, lineHeight: 18, textAlign: 'center' },
  overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.35)' },
  sheet: { backgroundColor: dash.card, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, gap: 10, paddingBottom: 36 },
  suggestion: { borderWidth: 1, borderColor: dash.line, borderRadius: 12, padding: 12 },
  suggestionText: { fontSize: 14, color: dash.ink },
  messageInput: {
    minHeight: 80,
    borderWidth: 1,
    borderColor: dash.line,
    borderRadius: 12,
    padding: 12,
    fontSize: 15,
    color: dash.ink,
    textAlignVertical: 'top',
  },
  cancel: { fontSize: 15, color: dash.inkSoft, fontWeight: '600' },
});
