import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { dash, phaseBanner } from '@/theme';

/**
 * "See what they'll see": a sample of her partner's screen built from HER
 * current switches, with made-up wording, so she knows exactly what is shared
 * before she sends a code. Nothing here is read from or sent to the server.
 */

interface Props {
  visible: boolean;
  onClose: () => void;
  name: string;
  sharePhase: boolean;
  shareToughDay: boolean;
  shareEnergyMood: boolean;
  /** Irregular / perimenopause: no cycle phase is ever shared. */
  adaptive: boolean;
}

const OUTLOOK = [
  { day: 'Thu', kind: 'Winding down', color: '#A0703C' },
  { day: 'Fri', kind: 'Winding down', color: '#A0703C' },
  { day: 'Sat', kind: 'Period', color: '#B04437' },
  { day: 'Sun', kind: 'Period', color: '#B04437' },
  { day: 'Mon', kind: 'Rising', color: '#56723F' },
];

export function PartnerPreviewSheet({ visible, onClose, name, sharePhase, shareToughDay, shareEnergyMood, adaptive }: Props) {
  const showPhase = sharePhase && !adaptive;
  const banner = phaseBanner.luteal;
  const nothingShared = !showPhase && !shareToughDay && !shareEnergyMood;

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={styles.sheet}>
          <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
            <Text style={styles.kicker}>SAMPLE · WHAT YOUR PARTNER SEES</Text>
            <Text style={styles.title}>Their CycleAlign home</Text>
            <Text style={styles.sub}>
              Based on your switches right now. Wording changes day to day — this is an example.
            </Text>

            <View style={styles.phone}>
              <Text style={styles.hello}>Hi Rahul 👋</Text>
              <Text style={styles.helloSub}>Here's how {name} is doing — only what she chooses to share.</Text>

              <View style={styles.card}>
                <Text style={styles.cardTitle}>How {name} is doing</Text>
                {showPhase && (
                  <View style={[styles.badge, { backgroundColor: banner.bg }]}>
                    <Text style={[styles.badgeText, { color: banner.accent }]}>Luteal</Text>
                  </View>
                )}
                {shareToughDay && (
                  <View style={styles.bubble}>
                    <Text style={styles.tough}>A tougher day — extra kindness helps</Text>
                    <Text style={styles.bubbleText}>
                      Energy is winding down today. Keep the evening calm and take one chore off her list.
                    </Text>
                  </View>
                )}
                {shareEnergyMood && <Text style={styles.logged}>Today {name} logged energy 2/5 · mood low</Text>}
                {nothingShared && (
                  <Text style={styles.empty}>Nothing is shared — all your switches are off.</Text>
                )}
              </View>

              {showPhase && (
                <View style={styles.card}>
                  <Text style={styles.cardTitle}>Coming up</Text>
                  <View style={styles.row}>
                    {OUTLOOK.map((d) => (
                      <View key={d.day} style={[styles.chip, { borderColor: `${d.color}55` }]}>
                        <Text style={styles.chipDay}>{d.day}</Text>
                        <View style={[styles.dot, { backgroundColor: d.color }]} />
                        <Text style={[styles.chipKind, { color: d.color }]} numberOfLines={2}>{d.kind}</Text>
                      </View>
                    ))}
                  </View>
                </View>
              )}

              <View style={styles.card}>
                <Text style={styles.cardTitle}>Send {name} some support</Text>
                <Text style={styles.reactions}>🤗  ☕  💛  🍫</Text>
              </View>
            </View>

            <Text style={styles.never}>
              They never see your period dates, symptoms, notes, health details or calendar, and they can't change
              anything in your account.
            </Text>

            <Pressable style={styles.btn} onPress={onClose}>
              <Text style={styles.btnText}>Got it</Text>
            </Pressable>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.35)' },
  sheet: { backgroundColor: dash.card, borderTopLeftRadius: 24, borderTopRightRadius: 24, maxHeight: '92%' },
  content: { padding: 22, paddingBottom: 36, gap: 12 },
  kicker: { fontSize: 11, fontWeight: '800', letterSpacing: 0.6, color: dash.sage },
  title: { fontSize: 19, fontWeight: '800', color: dash.ink },
  sub: { fontSize: 13, color: dash.inkSoft, lineHeight: 19 },
  phone: { backgroundColor: '#F4F0EA', borderRadius: 20, padding: 14, gap: 10, borderWidth: 1, borderColor: dash.line },
  hello: { fontSize: 18, fontWeight: '800', color: dash.ink },
  helloSub: { fontSize: 12.5, color: dash.inkSoft },
  card: { backgroundColor: dash.card, borderRadius: 16, padding: 12, gap: 8 },
  cardTitle: { fontSize: 14, fontWeight: '800', color: dash.ink },
  badge: { alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  badgeText: { fontSize: 11.5, fontWeight: '800' },
  bubble: { backgroundColor: '#FBEFE9', borderRadius: 12, padding: 10, gap: 4 },
  tough: { fontSize: 11.5, fontWeight: '700', color: '#B5493B' },
  bubbleText: { fontSize: 13, color: dash.ink, lineHeight: 19 },
  logged: { fontSize: 12.5, color: dash.inkSoft },
  empty: { fontSize: 12.5, color: dash.muted, fontStyle: 'italic' },
  row: { flexDirection: 'row', gap: 6 },
  chip: { flex: 1, borderWidth: 1, borderRadius: 10, paddingVertical: 6, alignItems: 'center', gap: 3 },
  chipDay: { fontSize: 11, color: dash.inkSoft, fontWeight: '700' },
  dot: { width: 6, height: 6, borderRadius: 3 },
  chipKind: { fontSize: 9.5, fontWeight: '700', textAlign: 'center' },
  reactions: { fontSize: 20, letterSpacing: 4 },
  never: { fontSize: 12.5, color: dash.inkSoft, lineHeight: 18, backgroundColor: '#F4F0EA', borderRadius: 10, padding: 10 },
  btn: { backgroundColor: dash.sage, borderRadius: 14, paddingVertical: 12, alignItems: 'center' },
  btnText: { color: '#fff', fontWeight: '700', fontSize: 14 },
});
