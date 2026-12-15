import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { dash } from '@/theme';
import { fonts } from '@/theme/fonts';
import { useFeatureFlags } from '@/lib/featureFlags';
import { useAppStore } from '@/lib/stores/useAppStore';
import { useRatingPrompt } from '@/lib/rating';
import { getMyInviteIfExists } from '@/lib/partnerSync';
import { isAdult } from '@/lib/partner/partnerShared';
import {
  markPartnerInvited,
  schedulePartnerNudge,
  shouldShowIntroCard,
  usePartnerIntro,
} from '@/lib/partner/partnerIntro';

/**
 * One-time "New: Partner sharing" card on Today (from day 3). Shown until she
 * opens it, dismisses it, or has already shared her code. Also schedules the
 * single reminder notification a week after she started.
 */
export function PartnerIntroCard() {
  const flagOn = useFeatureFlags((s) => s.partnerIntro);
  const profile = useAppStore((s) => s.profile);
  const firstSeenAt = useRatingPrompt((s) => s.firstSeenAt);
  const { dismissedAt, invited, dismiss } = usePartnerIntro();
  const [hasInvite, setHasInvite] = useState<boolean | null>(null);

  const eligible = shouldShowIntroCard({
    flagOn,
    firstSeenAt,
    dismissedAt,
    invited,
    isPartnerAccount: profile?.accountType === 'partner',
    underage: isAdult(profile?.birthDate) === false,
    now: Date.now(),
  });

  // Already shared a code (on this or another phone)? Then never show it.
  useEffect(() => {
    if (!flagOn || invited || !profile || profile.accountType === 'partner') return;
    getMyInviteIfExists()
      .then((link) => {
        if (link) markPartnerInvited();
        setHasInvite(!!link);
      })
      .catch(() => setHasInvite(false));
  }, [flagOn, invited, profile?.accountType]);

  useEffect(() => {
    if (flagOn && hasInvite === false && !invited && profile?.accountType !== 'partner' && isAdult(profile?.birthDate) !== false) {
      schedulePartnerNudge(firstSeenAt);
    }
  }, [flagOn, hasInvite, invited, firstSeenAt]);

  if (!eligible || hasInvite !== false) return null;

  return (
    <View style={styles.card} testID="partner-intro">
      <Text style={styles.kicker}>NEW</Text>
      <Text style={styles.title}>Partner sharing 💛</Text>
      <Text style={styles.body}>
        Let someone close to you know when to lean in — without having to explain. They get a short daily note,
        never your logs, and you choose what's shared.
      </Text>
      <View style={styles.row}>
        <Pressable
          style={styles.primary}
          onPress={() => {
            dismiss();
            router.push('/(tabs)/circle?tab=partner' as never);
          }}
        >
          <Text style={styles.primaryText}>Show me how</Text>
        </Pressable>
        <Pressable onPress={() => dismiss()} hitSlop={8}>
          <Text style={styles.ghost}>Not now</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: '#FFF6F0', borderRadius: 22, padding: 18, gap: 8, borderWidth: 1, borderColor: '#F3D9C8' },
  kicker: { fontSize: 11, fontWeight: '800', letterSpacing: 0.8, color: '#B5493B' },
  title: { fontFamily: fonts.heading, fontSize: 17, color: dash.ink },
  body: { fontSize: 14, color: dash.inkSoft, lineHeight: 20 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 16, marginTop: 4 },
  primary: { backgroundColor: dash.sage, borderRadius: 14, paddingVertical: 11, paddingHorizontal: 18 },
  primaryText: { color: '#FFFFFF', fontWeight: '800', fontSize: 13.5 },
  ghost: { color: dash.muted, fontWeight: '700', fontSize: 14 },
});
