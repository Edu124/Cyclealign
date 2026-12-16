import type React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { dash } from '@/theme';
import { useFeatureFlags } from '@/lib/featureFlags';
import { useGuides } from '@/lib/guides/useGuides';
import type { GuideId } from '@/lib/guides/content';

/** The "?" in a page header: opens that page's guide any time. */
export function GuideButton({ id, size = 34 }: { id: GuideId; size?: number }) {
  const enabled = useFeatureFlags((s) => s.pageGuides);
  const open = useGuides((s) => s.open);
  if (!enabled) return null;
  return (
    <Pressable
      onPress={() => open(id)}
      hitSlop={8}
      style={[styles.btn, { width: size, height: size, borderRadius: size / 2 }]}
      accessibilityRole="button"
      accessibilityLabel="How this page works"
      testID={`guide-button-${id}`}
    >
      <Text style={[styles.q, { fontSize: size * 0.5 }]}>?</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  btn: { borderWidth: 1.5, borderColor: dash.sage, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  q: { color: dash.sageDeep, fontWeight: '800' },
  row: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 },
  rowTitle: { flex: 1 },
});

/** A page title with the "?" on the right. */
export function GuideTitleRow({ id, children }: { id: GuideId; children: React.ReactNode }) {
  return (
    <View style={styles.row}>
      <View style={styles.rowTitle}>{children}</View>
      <GuideButton id={id} />
    </View>
  );
}
