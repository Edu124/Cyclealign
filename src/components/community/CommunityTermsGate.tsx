import { useState } from 'react';
import { Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { router } from 'expo-router';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useTalkPrefs } from '@/lib/stores/useTalkPrefs';
import { dash } from '@/theme';
import { fonts } from '@/theme/fonts';

interface Props {
  /** "Not now": leave the community (e.g. switch to another Circle tab). */
  onDecline: () => void;
}

/**
 * Shown before anyone can read or post in the Community (Apple guideline 1.2,
 * user-generated content): she must agree to the Terms of Use (EULA), which
 * make clear there is no tolerance for objectionable content or abusive users.
 */
export function CommunityTermsGate({ onDecline }: Props) {
  const acceptTerms = useTalkPrefs((s) => s.acceptTerms);
  const [checked, setChecked] = useState(false);

  return (
    <Animated.View entering={FadeInDown.duration(350)} style={styles.card}>
      <Text style={styles.kicker}>Before you join the conversation</Text>
      <Text style={styles.title} accessibilityRole="header">Community rules</Text>
      <Text style={styles.body}>
        Circle is a safe space for women to support each other. We have <Text style={styles.bold}>zero tolerance</Text> for
        objectionable content or abusive users.
      </Text>
      <View style={styles.list}>
        {[
          'No harassment, bullying, threats or hate speech',
          'No sexual or violent content, and no shaming of anyone’s body, health or choices',
          'No spam, no dangerous medical claims or diagnoses, no sharing other people’s details',
          '“Anonymous” hides your name from members, but every post stays linked to your account',
          'Report or hide anyone from the ⋯ menu. We review reports within 24 hours and remove content and ban users who break these rules',
        ].map((rule) => (
          <View key={rule} style={styles.rule}>
            <Text style={styles.dot}>•</Text>
            <Text style={styles.ruleText}>{rule}</Text>
          </View>
        ))}
      </View>

      <Pressable
        style={styles.checkRow}
        onPress={() => setChecked((v) => !v)}
        accessibilityRole="checkbox"
        accessibilityState={{ checked }}
        accessibilityLabel="I agree to the Terms of Use (EULA) and the community rules"
      >
        <View style={[styles.checkbox, checked && styles.checkboxOn]}>{checked && <Text style={styles.tick}>✓</Text>}</View>
        <Text style={styles.checkText}>
          I agree to the{' '}
          <Text style={styles.link} onPress={() => router.push('/terms')} accessibilityRole="link">
            Terms of Use (EULA)
          </Text>{' '}
          and these community rules.
        </Text>
      </Pressable>

      <TouchableOpacity
        style={[styles.cta, !checked && styles.ctaOff]}
        disabled={!checked}
        onPress={acceptTerms}
        accessibilityRole="button"
        accessibilityState={{ disabled: !checked }}
      >
        <Text style={styles.ctaText}>Agree & continue</Text>
      </TouchableOpacity>
      <TouchableOpacity onPress={onDecline} style={styles.later} accessibilityRole="button">
        <Text style={styles.laterText}>Not now</Text>
      </TouchableOpacity>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: dash.card, borderRadius: 22, padding: 20, gap: 12, borderWidth: 1, borderColor: dash.line },
  kicker: { fontSize: 11.5, fontWeight: '800', letterSpacing: 0.8, color: dash.sageDeep, textTransform: 'uppercase' },
  title: { fontFamily: fonts.heading, fontSize: 22, color: dash.ink },
  body: { fontSize: 14.5, lineHeight: 21, color: dash.ink },
  bold: { fontWeight: '800' },
  list: { gap: 8 },
  rule: { flexDirection: 'row', gap: 8 },
  dot: { fontSize: 14, color: dash.sageDeep, lineHeight: 20 },
  ruleText: { flex: 1, fontSize: 13.5, lineHeight: 20, color: dash.ink },
  checkRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingVertical: 4 },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: dash.inkSoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  checkboxOn: { backgroundColor: dash.sageDeep, borderColor: dash.sageDeep },
  tick: { color: '#FFFFFF', fontWeight: '800', fontSize: 13 },
  checkText: { flex: 1, fontSize: 14, lineHeight: 20, color: dash.ink },
  link: { color: dash.sageDeep, fontWeight: '700', textDecorationLine: 'underline' },
  cta: { backgroundColor: dash.sageDeep, borderRadius: 14, paddingVertical: 14, alignItems: 'center' },
  ctaOff: { opacity: 0.45 },
  ctaText: { color: '#FFFFFF', fontWeight: '800', fontSize: 15 },
  later: { alignItems: 'center', paddingVertical: 6 },
  laterText: { color: dash.inkSoft, fontWeight: '600', fontSize: 14 },
});
