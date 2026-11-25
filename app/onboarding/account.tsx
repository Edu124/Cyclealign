import { useEffect, useRef, useState } from 'react';
import {
  Alert,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { router } from 'expo-router';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import { Button, Screen, TextField } from '@/components/ui';
import { Logo3D } from '@/components/logo/Logo3D';
import { useOnboarding } from '@/lib/stores/useOnboarding';
import { useAppStore } from '@/lib/stores/useAppStore';
import { useSession } from '@/lib/stores/useSession';
import { nameFromMetadata, signUpWithEmail } from '@/lib/auth';
import { signInWithApple } from '@/lib/appleSignIn';
import { useGoogleSignIn } from '@/lib/hooks/useGoogleSignIn';
import { sendWelcomeNotification } from '@/lib/notifications';
import { pushCycleLog, pushProfile } from '@/lib/sync';
import { isSupabaseConfigured } from '@/lib/supabase';
import type { CycleLog, Profile } from '@/types/models';
import { palette, spacing } from '@/theme';
import { rhythmToProfile } from '@/lib/rhythm';
import { logMetaEvent } from '@/lib/ads/meta';

function notify(msg: string) {
  // window.alert works on web; Alert.alert works on iOS/Android. The old
  // web-only helper made every native sign-in failure silent.
  if (Platform.OS === 'web') window.alert(msg);
  else Alert.alert('Sign-in', msg);
}

export default function AccountStep() {
  const draft = useOnboarding();
  const { setProfile, addCycleLog, completeOnboarding } = useAppStore();
  const { session } = useSession();
  const existingProfile = useAppStore((s) => s.profile);
  const googleSignIn = useGoogleSignIn();

  const [name,     setName]     = useState(draft.name || existingProfile?.name || '');
  const [email,    setEmail]    = useState('');
  const [password, setPassword] = useState('');
  const [loading,  setLoading]  = useState(false);
  const [errors,   setErrors]   = useState<{ name?: string; email?: string; password?: string }>({});

  // One-shot guard: the session often arrives AFTER an explicit success path
  // has already navigated onward; without this, the effect fired again and
  // sent users back to the founder page a second time.
  const completedRef = useRef(false);

  // Already signed in (e.g. redoing cycle setup from the dashboard) — don't
  // ask for a second account. Save the updated cycle data and continue.
  useEffect(() => {
    if (!session || completedRef.current) return;
    completedRef.current = true;
    const { profile, log } = buildProfileAndLog();
    saveLocally(profile, log);
    syncToSupabase(profile, log);
    goHome();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session]);

  function validate(): boolean {
    const e: typeof errors = {};
    if (!name.trim())         e.name     = 'Please enter your name';
    if (!email.trim())        e.email    = 'Please enter your email';
    else if (!/\S+@\S+\.\S+/.test(email)) e.email = 'Enter a valid email address';
    if (password.length < 8) e.password = 'Password must be at least 8 characters';
    setErrors(e);
    return Object.keys(e).length === 0;
  }

  function buildProfileAndLog(nameOverride?: string): { profile: Profile; log: CycleLog } {
    const id = `local-${Date.now()}`;
    // Google/Apple sign-in can also land here via the "Log in" screen or a
    // web OAuth redirect — neither of those call sites has a name to pass
    // as an override, so fall back to whatever Supabase captured on the
    // session itself before defaulting to the typed field / "Friend".
    const sessionName = nameFromMetadata(
      session?.user?.user_metadata as Record<string, unknown> | undefined,
    );
    const profile: Profile = {
      id,
      name:           (nameOverride ?? sessionName ?? name).trim() || 'Friend',
      email:          email.trim() || undefined,
      gender:         'female',
      birthDate:      draft.birthDate ?? '',
      ...rhythmToProfile(draft),
      role:            draft.role ?? undefined,
      cycleRegularity: draft.cycleRegularity ?? undefined,
      healthContext:   draft.healthContext ?? undefined,
      cycleLengthRange: draft.cycleLengthRange ?? undefined,
    };
    const log: CycleLog = {
      id:        `log-${Date.now()}`,
      userId:    id,
      startDate: draft.lastPeriodStart ?? '',
      endDate:   null,
    };
    return { profile, log };
  }

  function saveLocally(profile: Profile, log: CycleLog) {
    setProfile(profile);
    if (log.startDate) addCycleLog(log);
    completeOnboarding();
  }

  async function syncToSupabase(profile: Profile, log: CycleLog) {
    try {
      await pushProfile(profile);
      if (log.startDate) await pushCycleLog(log);
    } catch {
      // Non-fatal.
    }
  }

  function goHome() {
    router.replace('/onboarding/founder');
  }

  const handleCreate = async () => {
    if (!validate()) return;
    setLoading(true);

    if (isSupabaseConfigured) {
      const res = await signUpWithEmail(email.trim(), password, name.trim());
      if (!res.ok) {
        setLoading(false);
        setErrors({ email: res.error });
        return;
      }
    }

    completedRef.current = true;
    const { profile, log } = buildProfileAndLog();
    saveLocally(profile, log);
    await syncToSupabase(profile, log);
    sendWelcomeNotification(profile.name);
    logMetaEvent('registration', 'email');
    setLoading(false);
    goHome();
  };

  const handleProvider = async (p: 'google' | 'apple') => {
    if (!isSupabaseConfigured) {
      notify('Social sign-in is available once the backend is connected.');
      return;
    }
    setLoading(true);
    const res = p === 'google' ? await googleSignIn.signIn() : await signInWithApple();
    setLoading(false);
    if (!res.ok) { notify(res.error ?? 'Sign-in failed'); return; }
    completedRef.current = true;
    logMetaEvent('registration', p);
    const { profile, log } = buildProfileAndLog(res.name);
    saveLocally(profile, log);
    await syncToSupabase(profile, log);
    sendWelcomeNotification(profile.name);
    goHome();
  };

  const handleSkip = () => {
    completedRef.current = true;
    const { profile, log } = buildProfileAndLog();
    saveLocally(profile, log);
    syncToSupabase(profile, log);
    goHome();
  };

  return (
    <Screen contentStyle={styles.content}>
      <Animated.View entering={FadeIn.duration(300)} style={styles.backRow}>
        <TouchableOpacity onPress={() => router.back()} hitSlop={12} style={styles.backBtn} activeOpacity={0.6}>
          <Text style={styles.backArrow}>‹</Text>
        </TouchableOpacity>
      </Animated.View>

      <Animated.View entering={FadeIn.duration(600)} style={styles.hero}>
        <Logo3D size={100} />
        <Text style={styles.title}>
          {name.trim() ? `Almost there, ${name.trim().split(' ')[0]}!` : 'Create your account'}
        </Text>
        <Text style={styles.subtitle}>
          Save your data and access CycleALIGN from any device.
        </Text>
      </Animated.View>

      <Animated.View entering={FadeInDown.delay(180).duration(500)} style={styles.form}>
        {/* Name */}
        <View>
          <TextField
            label="What should we call you?"
            placeholder="Your name"
            value={name}
            onChangeText={(t) => { setName(t); setErrors((e) => ({ ...e, name: undefined })); }}
            autoFocus
          />
          {errors.name ? <Text style={styles.fieldError}>{errors.name}</Text> : null}
        </View>

        {/* Email */}
        <View>
          <TextField
            label="Email"
            placeholder="you@example.com"
            autoCapitalize="none"
            keyboardType="email-address"
            value={email}
            onChangeText={(t) => { setEmail(t); setErrors((e) => ({ ...e, email: undefined })); }}
          />
          {errors.email ? <Text style={styles.fieldError}>{errors.email}</Text> : null}
        </View>

        {/* Password */}
        <View>
          <TextField
            label="Password"
            placeholder="At least 8 characters"
            secureTextEntry
            value={password}
            onChangeText={(t) => { setPassword(t); setErrors((e) => ({ ...e, password: undefined })); }}
          />
          {errors.password ? <Text style={styles.fieldError}>{errors.password}</Text> : null}
        </View>

        <Button
          label="Create account"
          onPress={handleCreate}
          loading={loading}
        />

        <View style={styles.divider}>
          <View style={styles.divLine} />
          <Text style={styles.divText}>or</Text>
          <View style={styles.divLine} />
        </View>

        <Button
          label="Continue with Google"
          variant="secondary"
          onPress={() => handleProvider('google')}
        />
        {/* Apple sign-in is native-iOS only; the Android/web fallback would
            need a separately maintained Apple Services ID + rotating key. */}
        {Platform.OS === 'ios' && (
          <Button
            label="Continue with Apple"
            variant="secondary"
            onPress={() => handleProvider('apple')}
          />
        )}

        <Pressable onPress={handleSkip} hitSlop={12}>
          <Text style={styles.skipText}>Skip — continue without an account →</Text>
        </Pressable>
      </Animated.View>

      <Animated.View entering={FadeInDown.delay(350).duration(500)} style={styles.privacyRow}>
        <Text style={styles.privacyText}>
          🔒 Your data is private and computed on-device. We never sell it.
        </Text>
      </Animated.View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content:    { flexGrow: 1, gap: spacing.lg },
  backRow:    { alignItems: 'flex-start' },
  backBtn:    { width: 34, height: 34, borderRadius: 17, backgroundColor: palette.surface, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: palette.line },
  backArrow:  { fontSize: 22, color: palette.inkSoft, lineHeight: 26 },
  hero:      { alignItems: 'center', gap: spacing.sm, paddingTop: spacing.xl },
  title:     { fontSize: 24, fontWeight: '800', color: palette.ink, textAlign: 'center', letterSpacing: -0.3 },
  subtitle:  { fontSize: 15, color: palette.inkSoft, textAlign: 'center', lineHeight: 22, paddingHorizontal: spacing.md },
  form:      { gap: spacing.md },
  fieldError:{ fontSize: 12, color: '#C2683F', fontWeight: '600', marginTop: 4, marginLeft: 4 },
  divider:   { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  divLine:   { flex: 1, height: 1, backgroundColor: palette.line },
  divText:   { color: palette.muted, fontSize: 13 },
  skipText:  { textAlign: 'center', fontSize: 13, fontWeight: '600', color: palette.lavenderDeep, marginTop: spacing.sm },
  privacyRow:{ borderTopWidth: 1, borderTopColor: palette.line, paddingTop: spacing.lg, marginTop: 'auto' },
  privacyText:{ textAlign: 'center', fontSize: 12, color: palette.muted, lineHeight: 18 },
});
