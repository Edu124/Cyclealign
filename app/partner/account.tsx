import { useState } from 'react';
import { Alert, Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { router } from 'expo-router';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import { Button, Screen, TextField } from '@/components/ui';
import { signUpWithEmail } from '@/lib/auth';
import { signInWithApple } from '@/lib/appleSignIn';
import { useGoogleSignIn } from '@/lib/hooks/useGoogleSignIn';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { pullState } from '@/lib/sync';
import { restoreFromCloud } from '@/lib/restoreSession';
import { acceptInvite } from '@/lib/partnerSync';
import { usePartnerJoin } from '@/lib/partner/partnerShared';
import { useAppStore } from '@/lib/stores/useAppStore';
import { useDailyLog } from '@/lib/stores/useDailyLog';
import { useSettings } from '@/lib/stores/useSettings';
import { resetNotificationsForSignOut } from '@/lib/notify/service';
import type { Profile } from '@/types/models';
import { palette, spacing } from '@/theme';
import { fonts } from '@/theme/fonts';
import { logMetaEvent } from '@/lib/ads/meta';

function notify(msg: string) {
  if (Platform.OS === 'web') window.alert(msg);
  else Alert.alert('Partner account', msg);
}

/**
 * Creates a PARTNER account: no cycle data, no onboarding questions. If the
 * person signs in with an account that already tracks a cycle, that account
 * is kept as it is and simply connected as her partner.
 */
export default function PartnerAccount() {
  const { code, name, clear } = usePartnerJoin();
  const googleSignIn = useGoogleSignIn();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({});

  if (!code) {
    // Arrived here without a code (e.g. back navigation after finishing).
    return (
      <Screen contentStyle={styles.content}>
        <Text style={styles.title}>Start with her invite code</Text>
        <Button label="Enter invite code" onPress={() => router.replace('/partner/join')} />
      </Screen>
    );
  }

  /** After sign-in/sign-up: set up the partner account and connect. */
  async function finish(displayName: string) {
    const { data } = await supabase.auth.getSession();
    const signedIn = !!data.session;

    if (signedIn) {
      // An existing CycleAlign account that tracks her own cycle stays as it is.
      const cloud = await pullState().catch(() => null);
      if (cloud?.profile && cloud.profile.accountType !== 'partner' && cloud.cycleLogs.length > 0) {
        await restoreFromCloud().catch(() => false);
        const res = await acceptInvite(code!, displayName);
        clear();
        notify(
          res.ok
            ? "You're connected. Because this account also tracks a cycle, you'll find her updates in Circle → Support someone."
            : res.error ?? 'Could not connect with that code.',
        );
        router.replace('/(tabs)/today');
        return;
      }
    }

    // A fresh partner account. Clear anything a previous user left on this device.
    useAppStore.getState().reset();
    useDailyLog.getState().reset();
    useSettings.getState().reset();
    await resetNotificationsForSignOut();

    const profile: Profile = {
      id: data.session?.user.id ?? `local-${Date.now()}`,
      name: displayName.trim() || 'Partner',
      gender: 'prefer_not_to_say',
      birthDate: '',
      avgCycleLength: 28,
      avgPeriodLength: 5,
      accountType: 'partner',
    };
    useAppStore.getState().setProfile(profile);
    useAppStore.getState().completeOnboarding();

    if (signedIn) {
      const res = await acceptInvite(code!, displayName);
      if (res.ok) clear();
      else notify(res.error ?? 'Could not connect with that code.');
    }
    // Not signed in yet (email confirmation): Partner Home connects as soon as
    // the session arrives — the code is kept on the device until then.
    router.replace('/partner');
  }

  async function createWithEmail() {
    const e: typeof errors = {};
    if (!/\S+@\S+\.\S+/.test(email.trim())) e.email = 'Enter a valid email address';
    if (password.length < 8) e.password = 'Password must be at least 8 characters';
    setErrors(e);
    if (Object.keys(e).length) return;
    setLoading(true);
    if (isSupabaseConfigured) {
      const res = await signUpWithEmail(email.trim(), password, name);
      if (!res.ok) {
        setLoading(false);
        setErrors({ email: res.error });
        return;
      }
      logMetaEvent('registration', 'email');
    }
    await finish(name);
    setLoading(false);
  }

  async function withProvider(p: 'google' | 'apple') {
    if (!isSupabaseConfigured) {
      notify('Social sign-in is available once the backend is connected.');
      return;
    }
    setLoading(true);
    const res = p === 'google' ? await googleSignIn.signIn() : await signInWithApple();
    if (!res.ok) {
      setLoading(false);
      notify(res.error ?? 'Sign-in failed');
      return;
    }
    logMetaEvent('registration', p);
    await finish(name || res.name || 'Partner');
    setLoading(false);
  }

  return (
    <Screen contentStyle={styles.content}>
      <TouchableOpacity onPress={() => router.back()} hitSlop={12} style={styles.backBtn} accessibilityLabel="Back">
        <Text style={styles.backArrow}>‹</Text>
      </TouchableOpacity>

      <Animated.View entering={FadeIn.duration(400)} style={styles.hero}>
        <Text style={styles.kicker}>Last step</Text>
        <Text style={styles.title}>{name ? `Create your account, ${name.split(' ')[0]}` : 'Create your account'}</Text>
        <Text style={styles.subtitle}>
          So you can see her updates on any device. Partner accounts never store any cycle or health data of their own.
        </Text>
      </Animated.View>

      <Animated.View entering={FadeInDown.delay(120).duration(400)} style={styles.form}>
        <View>
          <TextField
            label="Email"
            placeholder="you@example.com"
            autoCapitalize="none"
            keyboardType="email-address"
            value={email}
            onChangeText={(t) => {
              setEmail(t);
              setErrors((x) => ({ ...x, email: undefined }));
            }}
          />
          {errors.email ? <Text style={styles.fieldError}>{errors.email}</Text> : null}
        </View>
        <View>
          <TextField
            label="Password"
            placeholder="At least 8 characters"
            secureTextEntry
            value={password}
            onChangeText={(t) => {
              setPassword(t);
              setErrors((x) => ({ ...x, password: undefined }));
            }}
          />
          {errors.password ? <Text style={styles.fieldError}>{errors.password}</Text> : null}
        </View>
        <Button label="Create partner account" onPress={createWithEmail} loading={loading} />

        <View style={styles.divider}>
          <View style={styles.divLine} />
          <Text style={styles.divText}>or</Text>
          <View style={styles.divLine} />
        </View>

        <Button label="Continue with Google" variant="secondary" onPress={() => withProvider('google')} disabled={loading} />
        {Platform.OS === 'ios' && (
          <Button label="Continue with Apple" variant="secondary" onPress={() => withProvider('apple')} disabled={loading} />
        )}
      </Animated.View>

      <Text style={styles.privacy}>
        🔒 You'll only ever see what she chooses to share — never her logs, notes or calendar. She can stop sharing at any time.
      </Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { flexGrow: 1, gap: spacing.lg },
  backBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: palette.surface,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: palette.line,
  },
  backArrow: { fontSize: 22, color: palette.inkSoft, lineHeight: 26 },
  hero: { gap: spacing.sm },
  kicker: { fontSize: 12, fontWeight: '800', letterSpacing: 1, color: palette.lavenderDeep, textTransform: 'uppercase' },
  title: { fontFamily: fonts.headingBold, fontSize: 26, color: palette.ink },
  subtitle: { fontSize: 15, color: palette.inkSoft, lineHeight: 22 },
  form: { gap: spacing.md },
  fieldError: { fontSize: 12, color: '#B5472A', fontWeight: '600', marginTop: 4, marginLeft: 4 },
  divider: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  divLine: { flex: 1, height: 1, backgroundColor: palette.line },
  divText: { color: palette.inkSoft, fontSize: 13 },
  privacy: { fontSize: 12.5, color: palette.inkSoft, lineHeight: 18, textAlign: 'center', marginTop: 'auto' },
});
