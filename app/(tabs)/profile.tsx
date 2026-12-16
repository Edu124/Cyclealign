import { useEffect, useState } from 'react';
import { Alert, Linking, Modal, Platform, Pressable, Share, StyleSheet, Switch, Text, TextInput, TouchableOpacity, View } from 'react-native';
import Constants from 'expo-constants';
import * as Updates from 'expo-updates';
import { router } from 'expo-router';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { Card, DateField, TabScreen } from '@/components/ui';
import { GuideButton } from '@/components/guide/GuideButton';
import { useAutoGuide, useGuides } from '@/lib/guides/useGuides';
import { palette, phaseColors, spacing } from '@/theme';
import { useAppStore } from '@/lib/stores/useAppStore';
import { useSettings } from '@/lib/stores/useSettings';
import { usePrediction } from '@/lib/hooks/usePrediction';
import { resolveMode } from '@/lib/adaptive/mode';
import { CONTEXT_LABEL, REGULARITY_LABEL } from '@/components/adaptive/PersonalizeForm';
import { useLifeStage } from '@/lib/hooks/useLifeStage';
import { isAdult } from '@/lib/partner/partnerShared';
import { PREMIUM_PURCHASES_ENABLED } from '@/lib/stores/useSubscription';
import { deleteAccountData, pushProfile } from '@/lib/sync';
import { signOut } from '@/lib/auth';
import { useNotificationPrefs } from '@/lib/stores/useNotificationPrefs';
import { cancelAllNotifications, enablePushOrOpenSettings, recordEvents } from '@/lib/notify/service';
import { isCurrentUserAdmin } from '@/lib/expertRequests';
import { resetAccountScopedData } from '@/lib/accountReset';
import { openStoreReview, storeName } from '@/lib/rating';

const PHASE_LABELS: Record<string, string> = {
  menstrual: 'Menstrual',
  follicular: 'Follicular',
  ovulation: 'Ovulatory',
  luteal: 'Luteal',
};

const PHASE_EMOJI: Record<string, string> = {
  menstrual: '🌙',
  follicular: '🌱',
  ovulation: '✨',
  luteal: '🍂',
};

export default function Profile() {
  useAutoGuide('about');
  const version = Constants.expoConfig?.version ?? '1.0.0';
  // Which JS is actually running: "built-in" = the binary's embedded bundle,
  // otherwise the publish time of the applied OTA update. This is the ground
  // truth for "did the update land on this device?".
  const codeStamp = Updates.isEmbeddedLaunch || !Updates.createdAt
    ? 'built-in code'
    : `update ${Updates.createdAt.toISOString().slice(0, 16).replace('T', ' ')} UTC`;
  const profile = useAppStore((s) => s.profile);
  const prediction = usePrediction();
  const phase = prediction?.currentPhase ?? null;
  const phaseColor = phase ? phaseColors[phase].base : palette.lavenderDeep;

  const retailTherapy = useSettings((s) => s.retailTherapy);
  const appVersion = useSettings((s) => s.appVersion);
  const setSettings = useSettings((s) => s.set);
  const setProfile = useAppStore((s) => s.setProfile);
  const lifeStage = useLifeStage();
  const [birthDraft, setBirthDraft] = useState<string | null>(null);

  // Onboarding's "Maybe later — I'll enable from settings" skip promised this
  // toggle would exist here. The choice is saved on the device; the full set of
  // options (time, reminders, lock-screen privacy) lives in Notifications.
  const notificationsEnabled = useNotificationPrefs((s) => s.enabled === true);
  const setNotificationPrefs = useNotificationPrefs((s) => s.set);
  function toggleNotifications(v: boolean) {
    setNotificationPrefs({ enabled: v, chosen: true });
    recordEvents([{ at: Date.now(), status: v ? 'opt_in' : 'opt_out', type: 'daily_guidance' }]);
    if (v) enablePushOrOpenSettings();
    else cancelAllNotifications();
  }

  // Admin-only entry point to the "Talk with an Expert" submissions.
  const [isAdmin, setIsAdmin] = useState(false);
  useEffect(() => {
    isCurrentUserAdmin().then(setIsAdmin);
  }, []);

  // Backfill for accounts created before the birthday step existed: picking a
  // date saves it to the profile and syncs to the cloud immediately.
  function saveBirthday(iso: string) {
    setBirthDraft(iso);
    // 18+ only (Terms §3): an under-18 date is not saved or synced.
    if (isAdult(iso) === false) return;
    if (!profile) return;
    const updated = { ...profile, birthDate: iso };
    setProfile(updated);
    pushProfile(updated).catch(() => {});
  }

  // Free switch for now — when V2 goes Premium-only, restore the
  // subscription check here and in useIsV2.
  function selectVersion(v: 'v1' | 'v2') {
    setSettings({ appVersion: v });
  }

  const [pwModal, setPwModal] = useState(false);
  const [currentPw, setCurrentPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [pwError, setPwError] = useState('');
  const [pwSuccess, setPwSuccess] = useState(false);

  const initials = profile?.name
    ? profile.name.split(' ').map((n) => n[0]).join('').toUpperCase().slice(0, 2)
    : '?';

  async function handleSignOut() {
    await signOut();
    useAppStore.getState().reset();
    await resetAccountScopedData();
    router.replace('/onboarding/welcome');
  }

  function handleDeleteAccount() {
    Alert.alert(
      'Delete My Account',
      'This will permanently erase all your cycle data and preferences. This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete permanently',
          style: 'destructive',
          onPress: async () => {
            await deleteAccountData().catch(() => {});
            await signOut();
            useAppStore.getState().reset();
            await resetAccountScopedData();
            router.replace('/onboarding/welcome');
          },
        },
      ],
    );
  }

  // iOS has no back-button moment to pitch a referral at (unlike Android's
  // ExitFlowOverlay), so this is the one direct, always-available entry point.
  // This section only renders on iOS (gated below), so it always links
  // straight to the App Store listing.
  const REFERRAL_MESSAGE =
    "I've been using CycleAlign to work with my cycle instead of against it 🌙 " +
    'Join me — refer 3 friends and get a month free: https://apps.apple.com/app/id6788590698';
  async function handleReferAFriend() {
    try {
      await Share.share({ message: REFERRAL_MESSAGE });
    } catch {}
  }

  function handleChangePassword() {
    setPwError('');
    if (newPw.length < 8) { setPwError('New password must be at least 8 characters.'); return; }
    if (newPw !== confirmPw) { setPwError('Passwords do not match.'); return; }
    setPwSuccess(true);
    setTimeout(() => {
      setPwModal(false);
      setPwSuccess(false);
      setCurrentPw(''); setNewPw(''); setConfirmPw('');
    }, 1400);
  }

  return (
    <TabScreen>
      {/* Avatar + name */}
      <Animated.View entering={FadeInDown.duration(400)} style={styles.hero}>
        <View style={styles.guideCorner}>
          <GuideButton id="about" />
        </View>
        <View style={[styles.avatar, { backgroundColor: phaseColor + '28', borderColor: phaseColor }]}>
          <Text style={[styles.avatarText, { color: phaseColor }]}>{initials}</Text>
        </View>
        <Text style={styles.name}>{profile?.name ?? 'Your Profile'}</Text>
        {profile?.role && <Text style={styles.role}>{profile.role}</Text>}
      </Animated.View>

      {/* Personalisation — her own words, never a diagnosis */}
      <Animated.View entering={FadeInDown.delay(70).duration(400)}>
        <Card>
          <Text style={styles.cardLabel}>PERSONALIZED FOR YOU</Text>
          {profile?.cycleRegularity || profile?.healthContext ? (
            <>
              {profile?.cycleRegularity && <Text style={styles.phaseText}>{REGULARITY_LABEL[profile.cycleRegularity]}</Text>}
              {profile?.healthContext && <Text style={styles.nextPeriod}>{CONTEXT_LABEL[profile.healthContext]} · as you told us</Text>}
            </>
          ) : (
            <Text style={styles.nextPeriod}>Standard cycle experience. Tell us more to tune your recommendations.</Text>
          )}
          <Pressable onPress={() => router.push('/personalize' as never)} hitSlop={8} testID="open-personalize">
            <Text style={[styles.nextPeriod, { color: palette.lavenderDeep, fontWeight: '700', marginTop: 6 }]}>
              {profile?.cycleRegularity || profile?.healthContext ? 'Change' : 'Personalize CycleAlign'} ›
            </Text>
          </Pressable>
        </Card>
      </Animated.View>

      {/* Cycle snapshot */}
      {prediction && phase && resolveMode(profile) === 'regular' && (
        <Animated.View entering={FadeInDown.delay(80).duration(400)}>
          <Card>
            <Text style={styles.cardLabel}>CURRENT CYCLE</Text>
            <View style={styles.phaseRow}>
              <View style={[styles.phaseDot, { backgroundColor: phaseColor }]} />
              <Text style={styles.phaseText}>
                {prediction.estimateStale
                  ? `Day ${prediction.actualDay} since your last logged period`
                  : `${PHASE_EMOJI[phase]} ${PHASE_LABELS[phase]} phase — Day ${prediction.actualDay ?? prediction.dayOfCycle}${(prediction.actualDay ?? 0) > prediction.cycleLength ? '' : ` of ${prediction.cycleLength}`}`}
              </Text>
            </View>
            <Text style={styles.nextPeriod}>
              {prediction.estimateStale
                ? 'Your last period date may be out of date — update it on Home (✎)'
                : (prediction.daysLate ?? 0) > 0
                ? `Period is ${prediction.daysLate} day${prediction.daysLate === 1 ? '' : 's'} late — log it when it starts`
                : `Next period in ${prediction.daysUntilNextPeriod > 0 ? `${prediction.daysUntilNextPeriod} days` : 'approx. today'}`}
            </Text>
          </Card>
        </Animated.View>
      )}

      {/* Life stage / birthday */}
      {profile && (
        <Animated.View entering={FadeInDown.delay(100).duration(400)}>
          <Card>
            <Text style={styles.cardLabel}>LIFE STAGE</Text>
            {lifeStage ? (
              <Text style={styles.phaseText}>
                {lifeStage.stage.emoji} {lifeStage.stage.label} · age {lifeStage.age}
              </Text>
            ) : (
              <>
                <Text style={styles.nextPeriod}>
                  Add your birthday to unlock stage-of-life insights — recommendations
                  that evolve as you do.
                </Text>
                <DateField
                  label="Date of birth"
                  placeholder="Tap to choose your birth date"
                  value={birthDraft}
                  onChange={saveBirthday}
                  disableFuture
                  initialView="years"
                />
                {isAdult(birthDraft) === false && (
                  <Text style={styles.ageNotice}>
                    CycleAlign is for adults aged 18 and over, so this date wasn't saved. If it's a mistake, pick
                    your correct birth date.
                  </Text>
                )}
              </>
            )}
          </Card>
        </Animated.View>
      )}

      {/* Settings */}
      <Animated.View entering={FadeInDown.delay(120).duration(400)}>
        <Card padded={false}>
          <Text style={styles.sectionTitle}>Settings</Text>
          <View style={styles.divider} />
          <View style={styles.settingRow}>
            <View style={styles.settingText}>
              <Text style={styles.settingTitle}>Daily notifications</Text>
              <Text style={styles.settingDesc}>
                One short daily message based on your estimated cycle and check-ins.
              </Text>
              <Pressable onPress={() => router.push('/notification-settings')} hitSlop={8}>
                <Text style={styles.settingLink}>Time, reminders & privacy ›</Text>
              </Pressable>
            </View>
            <Switch
              value={notificationsEnabled}
              onValueChange={toggleNotifications}
              trackColor={{ false: palette.line, true: palette.lavenderDeep }}
              thumbColor="#FFFFFF"
            />
          </View>
          <View style={styles.divider} />
          <View style={styles.settingRow}>
            <View style={styles.settingText}>
              <Text style={styles.settingTitle}>Page guides</Text>
              <Text style={styles.settingDesc}>Short tips on what each page is for. Every page also has a ? at the top.</Text>
              <Pressable
                onPress={() => {
                  // Every page shows its guide again on the next visit, starting with Home.
                  useGuides.getState().resetSeen();
                  router.push('/(tabs)/today');
                }}
                hitSlop={8}
                testID="replay-guides"
              >
                <Text style={styles.settingLink}>Show page guides again ›</Text>
              </Pressable>
            </View>
          </View>
          {Platform.OS !== 'web' && (
            <>
              <View style={styles.divider} />
              <View style={styles.settingRow}>
                <View style={styles.settingText}>
                  <Text style={styles.settingTitle}>Enjoying CycleAlign?</Text>
                  <Text style={styles.settingDesc}>
                    A quick rating on {storeName()} helps more women find the app.
                  </Text>
                </View>
                <Pressable
                  style={styles.rateBtn}
                  onPress={() => {
                    openStoreReview().then((how) =>
                      recordEvents([{ at: Date.now(), status: 'prompt_accepted', type: 'rating_prompt', channel: 'in_app', detail: `profile:${how}` }]),
                    );
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={`Rate CycleAlign on ${storeName()}`}
                >
                  <Text style={styles.rateBtnText}>★ Rate</Text>
                </Pressable>
              </View>
            </>
          )}
          <View style={styles.divider} />
          <View style={styles.settingRow}>
            <View style={styles.settingText}>
              <Text style={styles.settingTitle}>Retail Therapy mode</Text>
              <Text style={styles.settingDesc}>
                When we sense a rough patch, we'll surprise you with a little feel-good
                shopping. No real charges, ever.
              </Text>
            </View>
            <Switch
              value={retailTherapy}
              onValueChange={(v) => setSettings({ retailTherapy: v })}
              trackColor={{ false: palette.line, true: palette.lavenderDeep }}
              thumbColor="#FFFFFF"
            />
          </View>
          <View style={styles.divider} />
          <View style={styles.settingRow}>
            <View style={styles.settingText}>
              <Text style={styles.settingTitle}>App experience</Text>
              <Text style={styles.settingDesc}>
                {appVersion === 'v1'
                  ? 'V1 — the current experience'
                  : 'V2 — early access (features arriving soon)'}
              </Text>
            </View>
            <View style={styles.versionToggle}>
              {(['v1', 'v2'] as const).map((v) => (
                <Pressable
                  key={v}
                  onPress={() => selectVersion(v)}
                  style={[styles.versionBtn, appVersion === v && styles.versionBtnActive]}
                >
                  <Text
                    style={[
                      styles.versionBtnText,
                      appVersion === v && styles.versionBtnTextActive,
                    ]}
                  >
                    {v.toUpperCase()}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>
        </Card>
      </Animated.View>

      {/* Account links */}
      <Animated.View entering={FadeInDown.delay(160).duration(400)}>
        <Card padded={false}>
          <Text style={styles.sectionTitle}>Account</Text>
          <View style={styles.divider} />
          <LinkRow label="Change Password"    onPress={() => setPwModal(true)} />
          <View style={styles.divider} />
          <LinkRow label="Privacy Settings"   onPress={() => router.push('/privacy-settings')} />
          <View style={styles.divider} />
          <LinkRow label="Terms & Conditions" onPress={() => router.push('/terms')} />
          <View style={styles.divider} />
          {/* Premium used external Razorpay payment links, which neither store
              allows for digital subscriptions (App Store 3.1.1, Google Play
              Payments policy), and nothing activated Premium after paying.
              Hidden on every platform until store billing (Apple IAP + Google
              Play Billing) with a Manage/Cancel button is built. */}
          {PREMIUM_PURCHASES_ENABLED && (
            <>
              <LinkRow label="Go Premium 🌿" onPress={() => router.push('/paywall')} />
              <View style={styles.divider} />
            </>
          )}
          <LinkRow label="Contact Us"         onPress={() => Linking.openURL('mailto:hellocyclealign@gmail.com')} />
          {isAdmin && (
            <>
              <View style={styles.divider} />
              <LinkRow label="Admin: Expert Requests" onPress={() => router.push('/admin-expert-requests')} />
            </>
          )}
        </Card>
      </Animated.View>

      {/* Referrals — iOS only; Android's referral pitch already lives on back-press (ExitFlowOverlay). */}
      {Platform.OS === 'ios' && (
        <Animated.View entering={FadeInDown.delay(185).duration(400)}>
          <Card padded={false}>
            <Text style={styles.sectionTitle}>Refer a Friend</Text>
            <View style={styles.divider} />
            <LinkRow label="Share with friends 🎁" onPress={handleReferAFriend} />
          </Card>
        </Animated.View>
      )}

      {/* Danger zone */}
      <Animated.View entering={FadeInDown.delay(210).duration(400)}>
        <Card padded={false}>
          <Text style={styles.sectionTitle}>Danger Zone</Text>
          <View style={styles.divider} />
          <Pressable onPress={handleDeleteAccount} style={styles.linkRow}>
            <Text style={[styles.linkLabel, { color: palette.danger }]}>Delete My Account</Text>
            <Text style={styles.chevron}>›</Text>
          </Pressable>
        </Card>
      </Animated.View>

      {/* Sign out */}
      <Animated.View entering={FadeInDown.delay(270).duration(400)}>
        <Pressable style={styles.signOutBtn} onPress={handleSignOut}>
          <Text style={styles.signOutText}>Sign Out</Text>
        </Pressable>
      </Animated.View>

      {/* Change password modal — conditionally mounted, not just visibility-toggled:
          an always-mounted <Modal> can conflict with another native modal
          presentation (e.g. Share.share()'s share sheet) on iOS. */}
      {pwModal && (
      <Modal visible transparent animationType="fade">
        <Pressable style={styles.overlay} onPress={() => { setPwModal(false); setPwError(''); }}>
          <Pressable style={styles.sheet} onPress={() => {}}>
            <Text style={styles.sheetTitle}>Change Password</Text>
            {pwSuccess ? (
              <View style={styles.successRow}>
                <Text style={styles.successText}>✓ Password updated successfully</Text>
              </View>
            ) : (
              <>
                <TextInput
                  style={styles.pwInput}
                  placeholder="Current password"
                  secureTextEntry
                  value={currentPw}
                  onChangeText={setCurrentPw}
                  placeholderTextColor={palette.muted}
                />
                <TextInput
                  style={styles.pwInput}
                  placeholder="New password (min 8 chars)"
                  secureTextEntry
                  value={newPw}
                  onChangeText={setNewPw}
                  placeholderTextColor={palette.muted}
                />
                <TextInput
                  style={styles.pwInput}
                  placeholder="Confirm new password"
                  secureTextEntry
                  value={confirmPw}
                  onChangeText={setConfirmPw}
                  placeholderTextColor={palette.muted}
                />
                {pwError ? <Text style={styles.pwError}>{pwError}</Text> : null}
                <TouchableOpacity style={styles.pwSaveBtn} onPress={handleChangePassword} activeOpacity={0.85}>
                  <Text style={styles.pwSaveBtnText}>Update Password</Text>
                </TouchableOpacity>
              </>
            )}
          </Pressable>
        </Pressable>
      </Modal>
      )}

      {/* Footer */}
      <Animated.View entering={FadeInDown.delay(300).duration(400)} style={styles.footer}>
        <Text style={styles.healthDisclaimer}>
          CycleAlign offers general wellness guidance and is not a substitute for professional
          medical advice, diagnosis, or treatment. Always consult a qualified healthcare provider
          with any questions about a medical condition.
        </Text>
        <Text style={styles.version}>CycleAlign v{version} · {codeStamp}</Text>
        <Text style={styles.copyright}>© 2026 CycleAlign · made with 💛 for the women, by the women</Text>
      </Animated.View>
    </TabScreen>
  );
}

function LinkRow({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={styles.linkRow}>
      <Text style={styles.linkLabel}>{label}</Text>
      <Text style={styles.chevron}>›</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  hero: { alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.md },
  guideCorner: { position: 'absolute', top: 0, right: 0, zIndex: 2 },
  avatar: {
    width: 80,
    height: 80,
    borderRadius: 40,
    borderWidth: 2.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontSize: 28, fontWeight: '800' },
  name: { fontSize: 22, fontWeight: '800', color: palette.ink },
  role: { fontSize: 14, color: palette.inkSoft, fontStyle: 'italic' },

  cardLabel: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1,
    color: palette.roseDeep,
    marginBottom: spacing.sm,
  },
  phaseRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  phaseDot: { width: 10, height: 10, borderRadius: 5 },
  phaseText: { fontSize: 15, fontWeight: '600', color: palette.ink, flex: 1 },
  nextPeriod: { fontSize: 13, color: palette.inkSoft, marginTop: 6 },

  sectionTitle: {
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 0.8,
    color: palette.muted,
    textTransform: 'uppercase',
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.lg,
    paddingBottom: spacing.sm,
  },
  linkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: spacing.lg,
    paddingHorizontal: spacing.xl,
  },
  linkLabel: { fontSize: 15, fontWeight: '600', color: palette.ink },
  chevron: { fontSize: 22, color: palette.muted },
  divider: { height: 1, backgroundColor: palette.line, marginHorizontal: spacing.xl },

  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.xl,
  },
  settingText: { flex: 1 },
  settingTitle: { fontSize: 15, fontWeight: '700', color: palette.ink },
  settingDesc: { fontSize: 12, color: palette.muted, marginTop: 3, lineHeight: 17 },
  rateBtn: { backgroundColor: palette.lavenderDeep, borderRadius: 999, paddingHorizontal: 16, paddingVertical: 9 },
  rateBtnText: { color: '#FFFFFF', fontWeight: '800', fontSize: 14 },
  settingLink: { fontSize: 12.5, fontWeight: '700', color: palette.lavenderDeep, marginTop: 6 },
  versionToggle: {
    flexDirection: 'row',
    backgroundColor: palette.surfaceAlt,
    borderRadius: 999,
    padding: 3,
    gap: 2,
  },
  versionBtn: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
  },
  versionBtnActive: { backgroundColor: palette.lavenderDeep },
  versionBtnText: { fontSize: 12, fontWeight: '800', color: palette.muted },
  versionBtnTextActive: { color: '#FFFFFF' },

  signOutBtn: {
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: palette.line,
    paddingVertical: 14,
    alignItems: 'center',
  },
  signOutText: { fontSize: 15, fontWeight: '600', color: palette.danger },

  footer: { alignItems: 'center', gap: 4, paddingTop: spacing.sm },
  healthDisclaimer: {
    fontSize: 11,
    color: palette.muted,
    textAlign: 'center',
    lineHeight: 16,
    paddingHorizontal: spacing.lg,
    marginBottom: 8,
  },
  version: { fontSize: 13, color: palette.muted },
  copyright: { fontSize: 12, color: palette.muted },

  // Change password modal
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', alignItems: 'center', padding: 24 },
  sheet: { width: '100%', backgroundColor: '#FFFFFF', borderRadius: 20, padding: 24, gap: 14 },
  sheetTitle: { fontSize: 18, fontWeight: '800', color: palette.ink, marginBottom: 4 },
  pwInput: {
    borderWidth: 1.5,
    borderColor: palette.line,
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    fontSize: 15,
    color: palette.ink,
    backgroundColor: palette.surface,
  },
  pwError: { fontSize: 13, color: palette.danger, fontWeight: '600' },
  pwSaveBtn: { backgroundColor: palette.lavenderDeep, borderRadius: 14, paddingVertical: 14, alignItems: 'center', marginTop: 4 },
  pwSaveBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
  successRow: { alignItems: 'center', paddingVertical: 16 },
  successText: { fontSize: 16, fontWeight: '700', color: '#56723F' },
  ageNotice: { fontSize: 13, lineHeight: 19, color: '#B5493B', marginTop: 8 },
});
