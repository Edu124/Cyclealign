import { useEffect, useRef, useState } from 'react';
import {
  Modal,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { dash } from '@/theme';
import { fonts } from '@/theme/fonts';
import { guideFor, useGuides } from '@/lib/guides/useGuides';

const MAX_SHEET_WIDTH = 520;

/**
 * The "how this page works" sheet: swipeable cards, dots, Next / Got it.
 * One instance in the root layout; pages open it with useAutoGuide (first
 * visit) or <GuideButton> (the ? in the header).
 */
export function PageGuideHost() {
  const openId = useGuides((s) => s.openId);
  const overrides = useGuides((s) => s.overrides);
  const close = useGuides((s) => s.close);
  const insets = useSafeAreaInsets();
  const { width: screenW } = useWindowDimensions();
  const width = Math.min(screenW, MAX_SHEET_WIDTH);
  const cardW = width - 40;
  const [page, setPage] = useState(0);
  const scroller = useRef<ScrollView>(null);

  useEffect(() => {
    setPage(0);
    scroller.current?.scrollTo({ x: 0, animated: false });
  }, [openId]);

  if (!openId) return null;
  const guide = guideFor(openId, overrides);
  const last = page >= guide.cards.length - 1;

  const go = (i: number) => {
    setPage(i);
    scroller.current?.scrollTo({ x: i * cardW, animated: true });
  };
  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const i = Math.round(e.nativeEvent.contentOffset.x / cardW);
    if (i !== page && i >= 0 && i < guide.cards.length) setPage(i);
  };

  return (
    <Modal visible transparent animationType="slide" onRequestClose={close} statusBarTranslucent>
      <Pressable style={styles.backdrop} onPress={close} accessibilityLabel="Close guide" />
      <View style={[styles.sheet, { width, paddingBottom: Math.max(insets.bottom, 16) + 8 }]} testID="page-guide">
        <View style={styles.handle} />
        <View style={styles.headRow}>
          <Text style={styles.kicker}>HOW THIS PAGE WORKS</Text>
          <Pressable onPress={close} hitSlop={10} accessibilityRole="button">
            <Text style={styles.skip}>Skip</Text>
          </Pressable>
        </View>
        <Text style={styles.title}>{guide.title}</Text>

        <ScrollView
          ref={scroller}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          onMomentumScrollEnd={onScroll}
          onScroll={onScroll}
          scrollEventThrottle={32}
          style={{ width: cardW, alignSelf: 'center' }}
        >
          {guide.cards.map((c, i) => (
            <View key={i} style={[styles.card, { width: cardW }]} accessible accessibilityLabel={`${c.title}. ${c.body} ${c.where ?? ''}`}>
              <View style={styles.iconWrap}>
                <Text style={styles.icon}>{c.icon}</Text>
              </View>
              <Text style={styles.cardTitle}>{c.title}</Text>
              <Text style={styles.cardBody}>{c.body}</Text>
              {c.where ? (
                <View style={styles.wherePill}>
                  <Text style={styles.whereText}>👉 {c.where}</Text>
                </View>
              ) : null}
            </View>
          ))}
        </ScrollView>

        <View style={styles.footer}>
          <View style={styles.dots}>
            {guide.cards.map((_, i) => (
              <Pressable key={i} onPress={() => go(i)} hitSlop={6} accessibilityLabel={`Tip ${i + 1} of ${guide.cards.length}`}>
                <View style={[styles.dot, i === page && styles.dotOn]} />
              </Pressable>
            ))}
          </View>
          <Pressable
            style={styles.cta}
            onPress={() => (last ? close() : go(page + 1))}
            accessibilityRole="button"
            testID="page-guide-next"
          >
            <Text style={styles.ctaText}>{last ? 'Got it' : 'Next'}</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(30,28,24,0.45)' },
  sheet: {
    position: 'absolute',
    bottom: 0,
    alignSelf: 'center',
    backgroundColor: dash.bg,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingTop: 10,
  },
  handle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: '#D9D2C5', marginBottom: 10 },
  headRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 20 },
  kicker: { fontSize: 11.5, letterSpacing: 1.2, fontWeight: '800', color: dash.sageDeep },
  skip: { fontSize: 14, fontWeight: '700', color: dash.muted },
  title: { fontFamily: fonts.headingBold, fontSize: 26, color: dash.ink, paddingHorizontal: 20, marginTop: 4, marginBottom: 12 },
  card: {
    backgroundColor: dash.card,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: dash.line,
    padding: 20,
    minHeight: 230,
    gap: 10,
  },
  iconWrap: { width: 52, height: 52, borderRadius: 16, backgroundColor: '#EEF3E6', alignItems: 'center', justifyContent: 'center' },
  icon: { fontSize: 26 },
  cardTitle: { fontFamily: fonts.heading, fontSize: 20, color: dash.ink },
  cardBody: { fontSize: 15, color: dash.inkSoft, lineHeight: 22 },
  wherePill: { alignSelf: 'flex-start', backgroundColor: '#F4F0EA', borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8, marginTop: 2 },
  whereText: { fontSize: 13.5, color: dash.ink, fontWeight: '600' },
  footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, marginTop: 16 },
  dots: { flexDirection: 'row', gap: 7, flexShrink: 1, flexWrap: 'wrap' },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#D9D2C5' },
  dotOn: { width: 22, backgroundColor: dash.sage },
  cta: { backgroundColor: dash.sage, borderRadius: 16, paddingVertical: 14, paddingHorizontal: 28 },
  ctaText: { color: '#FFFFFF', fontSize: 16, fontWeight: '800' },
});
