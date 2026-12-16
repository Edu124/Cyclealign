import { useEffect, useState } from 'react';
import { AppState, Pressable, StyleSheet, Text, View } from 'react-native';
import { dash } from '@/theme';
import { fonts } from '@/theme/fonts';
import { useAppStore } from '@/lib/stores/useAppStore';
import { useNotificationPrefs } from '@/lib/stores/useNotificationPrefs';
import { enablePushOrOpenSettings, hasPushPermission, isSupported, recordEvents } from '@/lib/notify/service';

/**
 * "Turn on your daily message" — shown on Home only when she never made the
 * choice herself. That happens after reinstalling and tapping "Log in":
 * onboarding (where we ask) is skipped, the phone never asked, and her
 * notifications were silently off (client report, Dec 2026).
 */
export function NotificationOptInCard() {
  const profile = useAppStore((s) => s.profile);
  const enabled = useNotificationPrefs((s) => s.enabled);
  const chosen = useNotificationPrefs((s) => s.chosen);
  const set = useNotificationPrefs((s) => s.set);
  const [busy, setBusy] = useState(false);

  // Came back from the phone's settings with notifications allowed: done.
  useEffect(() => {
    if (chosen || enabled === true) return;
    const sub = AppState.addEventListener('change', async (s) => {
      if (s === 'active' && (await hasPushPermission())) set({ enabled: true, chosen: true });
    });
    return () => sub.remove();
  }, [chosen, enabled]);

  if (!isSupported || !profile || profile.accountType === 'partner') return null;
  if (chosen || enabled === true) return null;

  const turnOn = async () => {
    setBusy(true);
    const granted = await enablePushOrOpenSettings();
    setBusy(false);
    if (granted) {
      set({ enabled: true, chosen: true });
      recordEvents([{ at: Date.now(), status: 'opt_in', type: 'daily_guidance', detail: 'home_card' }]);
    }
  };

  return (
    <View style={styles.card} testID="notification-opt-in">
      <Text style={styles.title}>Turn on your daily message 🔔</Text>
      <Text style={styles.body}>
        One short message a day, based on your cycle and check-ins — with one thing you can do. No more than two a
        day, never at night.
      </Text>
      <View style={styles.row}>
        <Pressable style={styles.primary} onPress={turnOn} disabled={busy} accessibilityRole="button">
          <Text style={styles.primaryText}>{busy ? 'One moment…' : 'Turn on'}</Text>
        </Pressable>
        <Pressable onPress={() => set({ enabled: false, chosen: true })} hitSlop={8}>
          <Text style={styles.ghost}>Not now</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: dash.card, borderRadius: 22, padding: 18, gap: 8, borderWidth: 1, borderColor: dash.line },
  title: { fontFamily: fonts.heading, fontSize: 17, color: dash.ink },
  body: { fontSize: 14, color: dash.inkSoft, lineHeight: 20 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 16, marginTop: 4 },
  primary: { backgroundColor: dash.sage, borderRadius: 14, paddingVertical: 11, paddingHorizontal: 18 },
  primaryText: { color: '#FFFFFF', fontWeight: '800', fontSize: 13.5 },
  ghost: { color: dash.muted, fontWeight: '700', fontSize: 14 },
});
