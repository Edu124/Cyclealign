import { useEffect, useState } from 'react';
import { AppState, Pressable, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { TabScreen } from '@/components/ui';
import { DashboardHeader } from '@/components/dashboard/DashboardHeader';
import { EnergyHeroCard } from '@/components/dashboard/EnergyHeroCard';
import { CycleOverviewCard } from '@/components/dashboard/CycleOverviewCard';
import { cycleStatus } from '@/lib/prediction/status';
import { usePromptCoordinator } from '@/lib/stores/usePromptCoordinator';
import { TodayFocusCard } from '@/components/dashboard/TodayFocusCard';
import { TodayTasksCard } from '@/components/dashboard/TodayTasksCard';
import { QuickLogCard } from '@/components/dashboard/QuickLogCard';
import { LogInsightCard } from '@/components/dashboard/LogInsightCard';
import { LifeStageCard } from '@/components/dashboard/LifeStageCard';
import { PeriodCheckInModal } from '@/components/dashboard/PeriodCheckInModal';
import { LeadershipStateCard } from '@/components/adaptive/LeadershipStateCard';
import { OptimizeDayModal } from '@/components/adaptive/OptimizeDayModal';
import { ClinicianPromptCard, PatternsCard, PersonalizePromptCard } from '@/components/adaptive/InsightCards';
import { PartnerIntroCard } from '@/components/partner/PartnerIntroCard';
import { NotificationOptInCard } from '@/components/notify/NotificationOptInCard';
import { GuideButton } from '@/components/guide/GuideButton';
import { useAutoGuide } from '@/lib/guides/useGuides';
import { useAdaptive } from '@/lib/adaptive/useAdaptive';
import { phaseReliability } from '@/lib/adaptive/mode';
import { EditPeriodDatesModal } from '@/components/dashboard/EditPeriodDatesModal';
import { usePrediction } from '@/lib/hooks/usePrediction';
import { useAppStore } from '@/lib/stores/useAppStore';
import { useDailyLog } from '@/lib/stores/useDailyLog';
import { analyzeLogs } from '@/lib/intelligence/logInsights';
import { useRetailTherapyTrigger } from '@/lib/retailTherapy/useRetailTherapyTrigger';
import { saleIsLive, useRetailTherapy } from '@/lib/stores/useRetailTherapy';
import { STOREFRONT_META } from '@/lib/retailTherapy/catalog';
import { useIsV2 } from '@/lib/hooks/useIsV2';
import { getMyInviteIfExists, publishAdaptiveStatus, publishDigestedStatus } from '@/lib/partnerSync';
import { partnerMessageBucket } from '../../supabase/functions/_shared/partnerDigest';
import {
  CAPACITY,
  FOCUS_TILES,
  HERO_GUIDANCE,
  capacityPhaseFor,
} from '@/lib/intelligence/capacity';
import { todayISO } from '@/lib/dates';
import { dash } from '@/theme';

export default function Today() {
  // Bumped each time the app returns to the foreground. Re-rendering recomputes
  // the prediction for today's date (the day may have changed while the app sat
  // in the background) and re-sends her partner status.
  const [resumeTick, setResumeTick] = useState(0);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') setResumeTick((t) => t + 1);
    });
    return () => sub.remove();
  }, []);
  const profile = useAppStore((s) => s.profile);
  const addCycleLog = useAppStore((s) => s.addCycleLog);
  const editLastPeriodRange = useAppStore((s) => s.editLastPeriodRange);
  const lastPeriodLog = useAppStore((s) => s.cycleLogs[0] ?? null);
  const prediction = usePrediction();
  const dailyLogs = useDailyLog((s) => s.logs);
  const [overdueDismissed, setOverdueDismissed] = useState(false);
  const periodPromptOpen = !!prediction?.isOverdue && !overdueDismissed;
  useEffect(() => {
    usePromptCoordinator.getState().setPeriodPromptOpen(periodPromptOpen);
    return () => usePromptCoordinator.getState().setPeriodPromptOpen(false);
  }, [periodPromptOpen]);
  const [editDateOpen, setEditDateOpen] = useState(false);
  const [optimizeOpen, setOptimizeOpen] = useState(false);
  const { mode } = useAdaptive();
  useAutoGuide(mode === 'regular' ? 'home' : 'home-adaptive', !!profile && (mode !== 'regular' || !!prediction));
  const cycleLogs = useAppStore((s) => s.cycleLogs);
  // Variable or unknown cycles / sparse history: general guidance + check-ins, no confident phase claims.
  const lowConfidence = phaseReliability(profile, cycleLogs) === 'partial';

  const logInsight = prediction ? analyzeLogs(dailyLogs, prediction) : null;

  // V2-gated features (AI coach entry point).
  const isV2 = useIsV2();

  // Notifications are planned in one place (lib/notify, mounted in the tabs
  // layout). A "cycle setup" notification lands here with ?editPeriod=1.
  const { editPeriod } = useLocalSearchParams<{ editPeriod?: string }>();
  useEffect(() => {
    if (editPeriod !== '1') return;
    if (lastPeriodLog) setEditDateOpen(true);
    router.setParams({ editPeriod: undefined });
  }, [editPeriod, lastPeriodLog?.id]);

  // Partner Sync: whenever her prediction or today's log changes, republish the
  // digested status onto her own link row (only if she's already connected to
  // a partner — this never creates a link on its own).
  useEffect(() => {
    if (mode === 'regular' && !prediction) return;
    getMyInviteIfExists().then((link) => {
      if (!link || link.status !== 'active') return;
      if (mode === 'regular' && prediction) publishDigestedStatus(link, prediction);
      else publishAdaptiveStatus(link);
    });
  }, [mode, prediction?.currentPhase, prediction ? capacityPhaseFor(prediction) : null, prediction?.isOverdue, dailyLogs[todayISO()], partnerMessageBucket(todayISO()), resumeTick]);

  // Retail Therapy: reacts to today's Quick Log (trigger sale / dissolve orders).
  // The shop never reacts to the health state of irregular / perimenopause users.
  useRetailTherapyTrigger(mode === 'regular' ? prediction : null);
  const saleEndsAt = useRetailTherapy((s) => s.saleEndsAt);
  const saleStorefront = useRetailTherapy((s) => s.saleStorefront);
  const saleLive = saleIsLive(saleEndsAt);

  function handleLogPeriodToday() {
    if (!profile) return;
    const today = todayISO();
    addCycleLog({ id: String(Date.now()), userId: profile.id, startDate: today });
    setOverdueDismissed(true);
  }

  // Regular users need a logged period to have a dashboard; irregular / perimenopause
  // users don't — their home is built from check-ins, not a cycle date.
  if (!profile || (mode === 'regular' && !prediction)) {
    return (
      <>
        <TabScreen gradient={[dash.bg, dash.bg]} contentStyle={styles.empty}>
          <Text style={styles.emptyEmoji}>🌸</Text>
          <Text style={styles.emptyText}>
            Tell us about your cycle and your dashboard comes to life.
          </Text>
          <Pressable
            style={styles.emptyCta}
            onPress={() => router.push('/onboarding/cycle')}
          >
            <Text style={styles.emptyCtaText}>Set up my cycle</Text>
          </Pressable>
        </TabScreen>
      </>
    );
  }

  const dateISO = todayISO();

  // Adaptive home: what she can DO today. No phase hero, no period prompts.
  if (mode !== 'regular' || !prediction) {
    return (
      <>
        <TabScreen gradient={[dash.bg, dash.bg]} contentStyle={styles.content}>
          <Animated.View entering={FadeInDown.duration(450)}>
            <DashboardHeader name={profile.name} onAvatarPress={() => router.push('/(tabs)/profile')} accessory={<GuideButton id="home-adaptive" />} />
          </Animated.View>

          <Animated.View entering={FadeInDown.delay(80).duration(450)}>
            <LeadershipStateCard onOptimize={() => setOptimizeOpen(true)} />
          </Animated.View>

          <ClinicianPromptCard />
          <NotificationOptInCard />
          <PartnerIntroCard />

          <Animated.View entering={FadeInDown.delay(115).duration(450)}>
            <QuickLogCard dateISO={dateISO} />
          </Animated.View>

          <PatternsCard />

          <Animated.View entering={FadeInDown.delay(140).duration(450)}>
            <TodayTasksCard dateISO={dateISO} />
          </Animated.View>

          {isV2 && (
            <Animated.View entering={FadeInDown.delay(180).duration(450)}>
              <Pressable
                style={({ pressed }) => [styles.coachCard, pressed && styles.coachCardPressed]}
                onPress={() => router.push('/ai-coach')}
              >
                <View style={styles.coachIcon}>
                  <Text style={styles.coachIconEmoji}>🌿</Text>
                </View>
                <View style={styles.coachTextWrap}>
                  <Text style={styles.coachTitle}>Ask Align ✨</Text>
                  <Text style={styles.coachSub}>Your leadership companion — plan your day, your week, your decisions</Text>
                </View>
                <Text style={styles.coachChevron}>›</Text>
              </Pressable>
            </Animated.View>
          )}
        </TabScreen>
        <OptimizeDayModal visible={optimizeOpen} onClose={() => setOptimizeOpen(false)} />
      </>
    );
  }

  const capPhase = capacityPhaseFor(prediction);
  const capacity = CAPACITY[capPhase];

  const status = cycleStatus(prediction);

  return (
    <>
      <TabScreen gradient={[dash.bg, dash.bg]} contentStyle={styles.content}>
        <Animated.View entering={FadeInDown.duration(450)}>
          <DashboardHeader
            name={profile.name}
            onAvatarPress={() => router.push('/(tabs)/profile')}
            accessory={<GuideButton id="home" />}
          />
        </Animated.View>

        <Animated.View entering={FadeInDown.delay(80).duration(450)}>
          <EnergyHeroCard
            phase={prediction.currentPhase}
            dayOfCycle={status.day}
            statusNote={status.note}
            stale={status.kind === 'stale'}
            capacity={capacity}
            hero={HERO_GUIDANCE[capPhase]}
            onEditPress={() => setEditDateOpen(true)}
            lowConfidence={lowConfidence}
            onCheckInPress={() => router.push('/check-in')}
          />
        </Animated.View>

        <Animated.View entering={FadeInDown.delay(90).duration(450)}>
          <LeadershipStateCard onOptimize={() => setOptimizeOpen(true)} />
        </Animated.View>

        <PersonalizePromptCard />
        <ClinicianPromptCard />
        <NotificationOptInCard />
        <PartnerIntroCard />

        {saleLive && (
          <Animated.View entering={FadeInDown.delay(100).duration(450)}>
            <Pressable
              style={({ pressed }) => [styles.saleBanner, pressed && { opacity: 0.85 }]}
              onPress={() => router.push('/flash-sale')}
            >
              <Text style={styles.saleEmoji}>{STOREFRONT_META[saleStorefront].emoji}</Text>
              <View style={{ flex: 1 }}>
                <Text style={styles.saleTitle}>
                  Tonight only: 70% off at {STOREFRONT_META[saleStorefront].title}
                </Text>
                <Text style={styles.saleSub}>A little treat while the storm passes →</Text>
              </View>
            </Pressable>
          </Animated.View>
        )}

        <Animated.View entering={FadeInDown.delay(115).duration(450)}>
          <QuickLogCard dateISO={dateISO} />
        </Animated.View>

        {logInsight && (
          <Animated.View entering={FadeInDown.delay(130).duration(450)}>
            <LogInsightCard insight={logInsight} />
          </Animated.View>
        )}

        <PatternsCard />

        <Animated.View entering={FadeInDown.delay(140).duration(450)}>
          <LifeStageCard />
        </Animated.View>

        {isV2 && (
          <Animated.View entering={FadeInDown.delay(150).duration(450)}>
            <Pressable
              style={({ pressed }) => [styles.coachCard, pressed && styles.coachCardPressed]}
              onPress={() => router.push('/ai-coach')}
            >
              <View style={styles.coachIcon}>
                <Text style={styles.coachIconEmoji}>🌿</Text>
              </View>
              <View style={styles.coachTextWrap}>
                <Text style={styles.coachTitle}>Ask Align ✨</Text>
                <Text style={styles.coachSub}>Your cycle coach — 5 questions a day</Text>
              </View>
              <Text style={styles.coachChevron}>›</Text>
            </Pressable>
          </Animated.View>
        )}

        <Animated.View entering={FadeInDown.delay(220).duration(450)}>
          <CycleOverviewCard
            dayOfCycle={prediction.dayOfCycle}
            displayDay={status.day}
            statusShort={
              status.kind === 'stale'
                ? 'Update your period date'
                : status.kind === 'late'
                  ? `Period ${prediction.daysLate}d late`
                  : null
            }
            cycleLength={prediction.cycleLength}
            phase={prediction.currentPhase}
            onPress={() => router.push('/(tabs)/plan')}
          />
        </Animated.View>

        {!lowConfidence && (
          <Animated.View entering={FadeInDown.delay(290).duration(450)}>
            <TodayFocusCard tiles={FOCUS_TILES[capPhase]} />
          </Animated.View>
        )}

        <Animated.View entering={FadeInDown.delay(360).duration(450)}>
          <TodayTasksCard dateISO={dateISO} />
        </Animated.View>
      </TabScreen>

      <OptimizeDayModal visible={optimizeOpen} onClose={() => setOptimizeOpen(false)} />

      <PeriodCheckInModal
        visible={periodPromptOpen}
        onYes={handleLogPeriodToday}
        onNotYet={() => setOverdueDismissed(true)}
      />

      {lastPeriodLog && (
        <EditPeriodDatesModal
          visible={editDateOpen}
          currentStartDate={lastPeriodLog.startDate}
          currentEndDate={lastPeriodLog.endDate ?? null}
          onClose={() => setEditDateOpen(false)}
          onSave={editLastPeriodRange}
        />
      )}
    </>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 18, gap: 16 },
  empty: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', gap: 14, paddingHorizontal: 32 },
  emptyEmoji: { fontSize: 40 },
  emptyText: { color: dash.inkSoft, fontSize: 16, textAlign: 'center', lineHeight: 23 },
  emptyCta: {
    backgroundColor: dash.sage,
    borderRadius: 16,
    paddingVertical: 14,
    paddingHorizontal: 28,
    marginTop: 6,
  },
  emptyCtaText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },

  coachCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: dash.insight,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: dash.sageTint,
    paddingVertical: 14,
    paddingHorizontal: 16,
  },
  coachCardPressed: { opacity: 0.75 },
  coachIcon: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: dash.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  coachIconEmoji: { fontSize: 20 },
  coachTextWrap: { flex: 1 },
  coachTitle: { fontSize: 15, fontWeight: '800', color: dash.ink },
  coachSub: { fontSize: 12, color: dash.inkSoft, marginTop: 1 },
  coachChevron: { fontSize: 24, color: dash.sage, fontWeight: '300' },

  saleBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#2E2A26',
    borderRadius: 18,
    paddingVertical: 14,
    paddingHorizontal: 16,
  },
  saleEmoji: { fontSize: 24 },
  saleTitle: { fontSize: 14, fontWeight: '800', color: '#F6C6A8' },
  saleSub: { fontSize: 12, color: '#D8CFC5', marginTop: 1 },
});
