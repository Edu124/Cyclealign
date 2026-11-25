import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { router } from 'expo-router';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import { Button, Screen, TextField } from '@/components/ui';
import { checkPartnerCode, CODE_ERROR } from '@/lib/partnerSync';
import { normaliseCode, usePartnerJoin } from '@/lib/partner/partnerShared';
import { palette, spacing } from '@/theme';
import { fonts } from '@/theme/fonts';

/**
 * "I'm joining as a partner" — no cycle questions. Step 1: her invite code.
 * Step 2: first name + 18+. Then the partner account screen.
 */
export default function PartnerJoin() {
  const draft = usePartnerJoin();
  const [step, setStep] = useState<'code' | 'about'>(draft.code ? 'about' : 'code');
  const [code, setCode] = useState(draft.code ?? '');
  const [name, setName] = useState(draft.name);
  const [adult, setAdult] = useState(false);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submitCode() {
    const clean = normaliseCode(code);
    if (clean.length !== 6) {
      setError('Invite codes have 6 letters and numbers.');
      return;
    }
    setChecking(true);
    setError(null);
    const result = await checkPartnerCode(clean);
    setChecking(false);
    if (result !== 'ok' && result !== 'unknown') {
      setError(CODE_ERROR[result]);
      return;
    }
    draft.set({ code: clean });
    setStep('about');
  }

  function submitAbout() {
    if (!name.trim()) {
      setError('Please enter your first name.');
      return;
    }
    if (!adult) {
      setError('Partner sharing is for people aged 18 or over.');
      return;
    }
    draft.set({ name: name.trim() });
    router.push('/partner/account');
  }

  function back() {
    setError(null);
    if (step === 'about') setStep('code');
    else if (router.canGoBack()) router.back();
    else router.replace('/onboarding/welcome');
  }

  return (
    <Screen contentStyle={styles.content}>
      <TouchableOpacity onPress={back} hitSlop={12} style={styles.backBtn} accessibilityLabel="Back">
        <Text style={styles.backArrow}>‹</Text>
      </TouchableOpacity>

      {step === 'code' ? (
        <Animated.View key="code" entering={FadeIn.duration(350)} style={styles.body}>
          <Text style={styles.kicker}>Joining as a partner</Text>
          <Text style={styles.title}>Enter her invite code</Text>
          <Text style={styles.subtitle}>
            She'll find it in CycleAlign under Circle → Invite your partner. It has 6 letters and numbers.
          </Text>
          <TextInput
            style={styles.codeInput}
            value={code}
            onChangeText={(t) => {
              setCode(normaliseCode(t));
              setError(null);
            }}
            placeholder="ABC234"
            placeholderTextColor={palette.muted}
            autoCapitalize="characters"
            autoCorrect={false}
            autoFocus
            accessibilityLabel="Invite code"
            onSubmitEditing={submitCode}
          />
          {error && <Text style={styles.error}>{error}</Text>}
          <Button label="Continue" onPress={submitCode} loading={checking} disabled={code.length !== 6} />
          <Text style={styles.note}>
            You won't be asked anything about periods or cycles. You'll only see what she chooses to share.
          </Text>
        </Animated.View>
      ) : (
        <Animated.View key="about" entering={FadeInDown.duration(350)} style={styles.body}>
          <Text style={styles.kicker}>Code accepted ✓</Text>
          <Text style={styles.title}>A little about you</Text>
          <TextField
            label="Your first name"
            placeholder="So she knows it's you"
            value={name}
            onChangeText={(t) => {
              setName(t);
              setError(null);
            }}
            autoFocus
            maxLength={40}
          />
          <Pressable
            style={styles.checkRow}
            onPress={() => {
              setAdult((v) => !v);
              setError(null);
            }}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: adult }}
          >
            <View style={[styles.checkbox, adult && styles.checkboxOn]}>
              {adult && <Text style={styles.checkmark}>✓</Text>}
            </View>
            <Text style={styles.checkLabel}>I'm 18 or older</Text>
          </Pressable>
          {error && <Text style={styles.error}>{error}</Text>}
          <Button label="Continue" onPress={submitAbout} />
        </Animated.View>
      )}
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
  body: { gap: spacing.md, paddingTop: spacing.lg },
  kicker: { fontSize: 12, fontWeight: '800', letterSpacing: 1, color: palette.lavenderDeep, textTransform: 'uppercase' },
  title: { fontFamily: fonts.headingBold, fontSize: 28, color: palette.ink },
  subtitle: { fontSize: 15, color: palette.inkSoft, lineHeight: 22 },
  codeInput: {
    fontSize: 30,
    letterSpacing: 8,
    fontWeight: '800',
    textAlign: 'center',
    color: palette.ink,
    backgroundColor: palette.surface,
    borderWidth: 1,
    borderColor: palette.line,
    borderRadius: 16,
    paddingVertical: 16,
  },
  error: { fontSize: 13, color: '#B5472A', fontWeight: '600' },
  note: { fontSize: 13, color: palette.inkSoft, lineHeight: 19, textAlign: 'center' },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 4 },
  checkbox: {
    width: 24,
    height: 24,
    borderRadius: 7,
    borderWidth: 2,
    borderColor: palette.muted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxOn: { borderColor: palette.lavenderDeep, backgroundColor: palette.lavenderDeep },
  checkmark: { color: '#FFFFFF', fontWeight: '800', fontSize: 14 },
  checkLabel: { fontSize: 15, color: palette.ink, fontWeight: '600' },
});
