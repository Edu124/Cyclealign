import { StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import Animated, { FadeIn } from 'react-native-reanimated';
import { StepScaffold } from '@/components/onboarding/StepScaffold';
import { DateField } from '@/components/ui';
import { useOnboarding } from '@/lib/stores/useOnboarding';
import { isAdult } from '@/lib/partner/partnerShared';
import { palette } from '@/theme';

export default function BirthdateStep() {
  const { birthDate, set } = useOnboarding();
  // CycleAlign is for adults (Terms §3, 18+ store rating, India DPDP Act:
  // under-18s would need verifiable parental consent). Nothing has been sent
  // to our servers at this step, so an under-18 date simply stops here.
  const underage = isAdult(birthDate) === false;

  return (
    <StepScaffold
      step={2}
      total={6}
      title="When were you born?"
      subtitle="Your age helps us tailor insights to your stage of life. CycleAlign is for adults aged 18 and over."
      nextDisabled={!birthDate || underage}
      onNext={() => router.push('/onboarding/cycle')}
    >
      <DateField
        label="Date of birth"
        placeholder="Tap to choose your birth date"
        value={birthDate}
        onChange={(iso) => set({ birthDate: iso })}
        disableFuture
        initialView="years"
      />
      {underage && (
        <Animated.View entering={FadeIn.duration(250)} style={styles.notice} accessibilityLiveRegion="polite">
          <Text style={styles.noticeTitle}>CycleAlign is for adults</Text>
          <Text style={styles.noticeBody}>
            You need to be 18 or older to use CycleAlign. We haven't saved anything you've entered.
            If you picked the wrong date, tap it above to change it.
          </Text>
        </Animated.View>
      )}
    </StepScaffold>
  );
}

const styles = StyleSheet.create({
  notice: { backgroundColor: '#FBEFE9', borderRadius: 14, padding: 14, gap: 4, marginTop: 4 },
  noticeTitle: { fontSize: 15, fontWeight: '700', color: palette.ink },
  noticeBody: { fontSize: 13.5, lineHeight: 20, color: palette.inkSoft },
});
