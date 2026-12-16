import { StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { Card, TabScreen } from '@/components/ui';
import { PhaseTimeline } from '@/components/cycle/PhaseTimeline';
import { PhaseCard } from '@/components/cycle/PhaseCard';
import { usePrediction } from '@/lib/hooks/usePrediction';
import { useAppStore } from '@/lib/stores/useAppStore';
import { getPhases } from '@/lib/prediction/phases';
import { phaseColors, palette, spacing } from '@/theme';
import { resolveMode } from '@/lib/adaptive/mode';
import { AdaptiveInsights } from '@/components/adaptive/AdaptiveInsights';
import { GuideButton, GuideTitleRow } from '@/components/guide/GuideButton';
import { useAutoGuide } from '@/lib/guides/useGuides';

export default function Phases() {
  const profile = useAppStore((s) => s.profile);
  const prediction = usePrediction();
  const adaptiveView = !!profile && resolveMode(profile) !== 'regular';
  useAutoGuide(adaptiveView ? 'insights-adaptive' : 'insights', adaptiveView || (!!profile && !!prediction));

  // Irregular / perimenopause users aren't shown a phase explorer — their insights are their own patterns.
  if (profile && resolveMode(profile) !== 'regular') {
    return (
      <TabScreen>
        <View style={styles.guideCorner}>
          <GuideButton id="insights-adaptive" />
        </View>
        <AdaptiveInsights />
      </TabScreen>
    );
  }

  if (!profile || !prediction) {
    return (
      <TabScreen contentStyle={styles.empty}>
        <Text style={styles.emptyText}>
          Set up your cycle to explore your phases.
        </Text>
      </TabScreen>
    );
  }

  const phases = getPhases(prediction.cycleLength, profile.avgPeriodLength);
  const activeKey = prediction.currentPhase;

  return (
    <TabScreen>
      <Animated.View entering={FadeInDown.duration(500)}>
        <GuideTitleRow id="insights">
          <Text style={styles.title}>Your phases</Text>
        </GuideTitleRow>
        <Text style={styles.subtitle}>
          {prediction.estimateStale
            ? `It's day ${prediction.actualDay} since your last logged period — update your period date for accurate phases.`
            : (prediction.daysLate ?? 0) > 0
              ? `You're on day ${prediction.actualDay} — your period is ${prediction.daysLate} day${prediction.daysLate === 1 ? '' : 's'} late (usual cycle ${prediction.cycleLength} days).`
              : `You're on day ${prediction.dayOfCycle} of a ${prediction.cycleLength}-day cycle.`}
        </Text>
      </Animated.View>

      <Animated.View entering={FadeInDown.delay(120).duration(500)}>
        <Card>
          <PhaseTimeline
            phases={phases}
            cycleLength={prediction.cycleLength}
            activeKey={activeKey}
            dayOfCycle={prediction.dayOfCycle}
          />
        </Card>
      </Animated.View>

      <View style={styles.list}>
        {phases.map((p, i) => (
          <Animated.View
            key={p.key}
            entering={FadeInDown.delay(220 + i * 80).duration(500)}
          >
            <PhaseCard
              phase={p}
              color={phaseColors[p.key].deep}
              active={p.key === activeKey}
              defaultExpanded={p.key === activeKey}
            />
          </Animated.View>
        ))}
      </View>
    </TabScreen>
  );
}

const styles = StyleSheet.create({
  guideCorner: { alignItems: 'flex-end', marginBottom: -8 },
  empty: { flexGrow: 1, justifyContent: 'center', alignItems: 'center' },
  emptyText: { color: palette.inkSoft, fontSize: 16, textAlign: 'center' },
  title: { fontSize: 26, fontWeight: '800', color: palette.ink },
  subtitle: { fontSize: 15, color: palette.inkSoft, marginTop: 4 },
  list: { gap: spacing.md },
});
