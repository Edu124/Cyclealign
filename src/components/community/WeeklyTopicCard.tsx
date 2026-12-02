import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { dash, spacing } from '@/theme';
import type { WeeklyTopic } from '@/types/models';
import { TopicPoll } from './TopicPoll';

interface Props {
  topic: WeeklyTopic;
  replyCount: number;
  onReply: () => void;
  /** Admin preview: shows the card exactly, but nothing can be voted or sent. */
  preview?: boolean;
}

const PHASE_TAG: Record<string, string> = {
  menstrual: 'Menstrual',
  follicular: 'Follicular',
  ovulation: 'Ovulatory window',
  luteal: 'Luteal',
};

/** "Luteal", "Menstrual & Luteal" — nothing for all-phases topics. */
export function phaseTagLabel(tags: WeeklyTopic['phaseTags']): string | null {
  const named = (tags ?? []).filter((t) => t !== 'all').map((t) => PHASE_TAG[t]).filter(Boolean);
  return named.length ? named.join(' & ') : null;
}

export function WeeklyTopicCard({ topic, replyCount, onReply, preview = false }: Props) {
  const format = topic.format ?? 'text';
  const hasPoll = format !== 'text' && !!topic.pollOptions && topic.pollOptions.length >= 2;
  // A poll-only topic, or one with responses switched off, has no written answers.
  const takesText = format !== 'poll' && topic.commentsEnabled !== false;
  const label = topic.isPinned ? 'Community pick' : 'This week';
  const phaseTag = phaseTagLabel(topic.phaseTags);

  return (
    <Animated.View entering={FadeInDown.duration(400)} style={styles.card}>
      <View style={styles.topRow}>
        <View style={styles.pill}>
          <Text style={styles.pillText}>✦ {label}{topic.category ? ` · ${topic.category}` : ''}</Text>
        </View>
        {replyCount > 0 && (
          <Text style={styles.replyCount}>{replyCount} {replyCount === 1 ? 'voice' : 'voices'}</Text>
        )}
      </View>
      {phaseTag && (
        <Text style={styles.phaseTag} accessibilityLabel={`Topic for the ${phaseTag} phase. Phases are estimates and everyone is welcome.`}>
          {phaseTag} phase topic · everyone welcome
        </Text>
      )}

      <Text style={styles.title} accessibilityRole="header">{topic.title}</Text>

      {topic.body ? <Text style={styles.body}>{topic.body}</Text> : null}

      {hasPoll && (
        <TopicPoll topicId={topic.id} options={topic.pollOptions!} onTellMore={takesText ? onReply : undefined} preview={preview} />
      )}

      {takesText && (
        <TouchableOpacity
          style={styles.cta}
          onPress={onReply}
          activeOpacity={0.8}
          accessibilityRole="button"
          accessibilityLabel={`Share your thoughts on: ${topic.title}`}
        >
          <Text style={styles.ctaText}>Share your thoughts →</Text>
        </TouchableOpacity>
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  phaseTag: { fontSize: 11.5, fontWeight: '600', color: dash.inkSoft },
  card: {
    backgroundColor: '#EFF5E9',
    borderRadius: 20,
    padding: spacing.xl,
    gap: 12,
    borderWidth: 1,
    borderColor: '#D4E2C5',
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  pill: {
    flexShrink: 1,
    backgroundColor: dash.sage + '22',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 20,
  },
  pillText: {
    fontSize: 11,
    fontWeight: '800',
    color: dash.sageDeep,
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  replyCount: {
    fontSize: 12,
    color: dash.inkSoft,
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
    color: dash.ink,
    lineHeight: 26,
    letterSpacing: -0.3,
  },
  body: {
    fontSize: 14,
    color: dash.inkSoft,
    lineHeight: 21,
  },
  cta: {
    alignSelf: 'flex-start',
    minHeight: 44,
    justifyContent: 'center',
  },
  ctaText: {
    fontSize: 14,
    fontWeight: '700',
    color: dash.sageDeep,
  },
});
