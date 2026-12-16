import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { phaseBanner, dash } from '@/theme';
import { fonts } from '@/theme/fonts';
import { PhaseKey } from '@/types/models';
import { Capacity, HeroGuidance, ENERGY_NOTE } from '@/lib/intelligence/capacity';
import { Icon } from './Icon';
import { BatteryIcon } from './BatteryIcon';

const PHASE_TITLE: Record<PhaseKey, string> = {
  menstrual: 'Menstrual',
  follicular: 'Follicular',
  ovulation: 'Ovulatory',
  luteal: 'Luteal',
};

interface Props {
  phase: PhaseKey;
  dayOfCycle: number;
  capacity: Capacity;
  hero: HeroGuidance;
  /** Opens the "edit period start date" flow. Omit to hide the edit affordance. */
  onEditPress?: () => void;
  /**
   * Not enough consistent history (or she said her cycle varies / she isn't
   * sure): keep the day count and period editing, but no confident phase
   * energy or focus claims — her check-in leads instead.
   */
  lowConfidence?: boolean;
  /** Opens today's check-in (used by the low-confidence card). */
  onCheckInPress?: () => void;
  /** Late / out-of-date explanation under the day count (from cycleStatus). */
  statusNote?: string | null;
  /**
   * Her period date looks out of date (long overdue): no phase claim at all,
   * just a clear ask to update it — her check-in leads meanwhile.
   */
  stale?: boolean;
}

export function EnergyHeroCard({
  phase,
  dayOfCycle,
  capacity,
  hero,
  onEditPress,
  lowConfidence: lowConfidenceProp,
  onCheckInPress,
  statusNote,
  stale,
}: Props) {
  const lowConfidence = lowConfidenceProp || stale;
  const accent = phaseBanner[phase].accent;
  const bg = phaseBanner[phase].bg;

  return (
    <View style={[styles.card, { backgroundColor: bg }]}>
      {/* decorative leaf branch */}
      <View style={styles.leaf} pointerEvents="none">
        <Svg width={120} height={120} viewBox="0 0 120 120">
          <Path
            d="M100 10C70 20 50 45 40 80M70 25c8 2 14 0 18-6M62 42c9 3 16 1 21-5M54 60c9 3 16 1 21-5M47 78c8 3 15 1 20-4"
            stroke={accent}
            strokeWidth={2}
            fill="none"
            strokeLinecap="round"
            opacity={0.18}
          />
        </Svg>
      </View>

      <View style={styles.top}>
        <View style={styles.dayRow}>
          <View style={[styles.dot, { backgroundColor: accent }]} />
          <Text style={[styles.dayText, { color: accent }]}>Day {dayOfCycle}</Text>
          {onEditPress && (
            <Pressable
              onPress={onEditPress}
              hitSlop={10}
              style={[styles.editBtn, { backgroundColor: `${accent}1A` }]}
            >
              <Icon name="pencil" color={accent} size={13} strokeWidth={2} />
            </Pressable>
          )}
        </View>
        {statusNote ? (
          <Pressable onPress={onEditPress} disabled={!onEditPress} hitSlop={6} testID="cycle-status-note">
            <Text style={[styles.statusNote, { color: accent }]}>{statusNote}</Text>
          </Pressable>
        ) : null}
        {stale ? (
          <Text style={[styles.phaseSoft, { color: accent }]}>Phase estimate paused</Text>
        ) : lowConfidence ? (
          <Text style={[styles.phaseSoft, { color: accent }]}>Your personal pattern may suggest the {PHASE_TITLE[phase].toLowerCase()} phase</Text>
        ) : (
          <Text style={[styles.phase, { color: accent }]}>{PHASE_TITLE[phase]} Phase</Text>
        )}
      </View>

      {lowConfidence ? (
        <>
          <View style={styles.divider} />
          <Text style={styles.softTitle}>
            {stale
              ? "It's been a while since your last logged period."
              : "Not enough history yet — let's start with your check-in."}
          </Text>
          <Text style={styles.softBody}>
            {stale
              ? "Did a period start since then? Update the date with ✎ above and your phases will be right again. Until then, today's plan follows how you actually feel."
              : 'Your cycle can vary, so today\'s plan follows how you actually feel. Want to try a short focus session on the one task that matters most, with a break after?'}
          </Text>
          {onCheckInPress && (
            <Pressable
              onPress={onCheckInPress}
              style={[styles.softCta, { borderColor: `${accent}55` }]}
              accessibilityRole="button"
            >
              <Text style={[styles.softCtaText, { color: accent }]}>Check in for today</Text>
            </Pressable>
          )}
        </>
      ) : (
      <>

      <View style={styles.divider} />

      <View style={styles.energyRow}>
        <View style={styles.energyText}>
          <Text style={styles.energyLabel}>Today's Energy</Text>
          <Text
            // "MEDIUM" at full size was cut to "MEDI…" on smaller iPhones.
            style={[styles.energyValue, String(capacity).length > 4 && styles.energyValueLong, { color: accent }]}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.55}
          >
            {capacity}
          </Text>
          <Text style={styles.energyNote}>{ENERGY_NOTE[capacity]}</Text>
        </View>
        <View style={[styles.ring, { borderColor: `${accent}33` }]}>
          <BatteryIcon level={capacity} color={accent} size={58} />
        </View>
      </View>

      <View style={[styles.guideRow, { borderColor: `${accent}22` }]}>
        <GuideItem icon="moon" label="Focus on" value={hero.focus} accent={accent} />
        <View style={styles.guideDivider} />
        <GuideItem icon="document" label="Good for" value={hero.goodFor} accent={accent} />
        <View style={styles.guideDivider} />
        <GuideItem icon="clock" label="Save for later" value={hero.avoid} accent={accent} />
      </View>
      </>
      )}
    </View>
  );
}

function GuideItem({
  icon,
  label,
  value,
  accent,
}: {
  icon: 'moon' | 'document' | 'clock';
  label: string;
  value: string;
  accent: string;
}) {
  return (
    <View style={styles.guideItem}>
      <View style={[styles.guideIcon, { backgroundColor: `${accent}1A` }]}>
        <Icon name={icon} color={accent} size={16} />
      </View>
      <Text style={styles.guideLabel}>{label}</Text>
      <Text style={styles.guideValue} numberOfLines={2}>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 26, padding: 22, overflow: 'hidden' },
  leaf: { position: 'absolute', top: -6, right: -6 },
  top: { gap: 6 },
  dayRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  dot: { width: 9, height: 9, borderRadius: 5 },
  dayText: { fontSize: 14, fontWeight: '600' },
  editBtn: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 2,
  },
  phase: { fontFamily: fonts.headingBold, fontSize: 26 },
  statusNote: { fontSize: 13, fontWeight: '700', lineHeight: 18 },
  phaseSoft: { fontFamily: fonts.heading, fontSize: 19, lineHeight: 25 },
  softTitle: { fontSize: 16, fontWeight: '700', color: dash.ink, lineHeight: 22 },
  softBody: { fontSize: 14.5, color: dash.ink, lineHeight: 21, marginTop: 6 },
  softCta: { alignSelf: 'flex-start', marginTop: 14, borderWidth: 1.5, borderRadius: 999, paddingHorizontal: 16, paddingVertical: 9 },
  softCtaText: { fontSize: 14, fontWeight: '700' },
  divider: { height: 1, backgroundColor: 'rgba(46,42,37,0.08)', marginVertical: 16 },
  energyRow: { flexDirection: 'row', alignItems: 'center' },
  energyText: { flex: 1, minWidth: 0, marginRight: 10 },
  energyLabel: { fontSize: 15, color: dash.inkSoft },
  energyValue: { fontFamily: fonts.headingBold, fontSize: 46, lineHeight: 54 },
  energyValueLong: { fontSize: 34, lineHeight: 44 },
  energyNote: { fontSize: 15, color: dash.ink },
  ring: {
    width: 116,
    height: 116,
    borderRadius: 58,
    borderWidth: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  guideRow: {
    flexDirection: 'row',
    marginTop: 18,
    paddingTop: 16,
    borderTopWidth: 1,
  },
  guideItem: { flex: 1, alignItems: 'center', gap: 4, paddingHorizontal: 4 },
  guideIcon: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  guideLabel: { fontSize: 11, color: dash.muted, fontWeight: '600' },
  guideValue: { fontSize: 13, color: dash.ink, fontWeight: '600', textAlign: 'center' },
  guideDivider: { width: 1, backgroundColor: 'rgba(46,42,37,0.08)', marginVertical: 2 },
});
