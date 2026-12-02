import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { dash } from '@/theme';
import { castPollVote, fetchMyVote, fetchPollResults, trackTalkEvent } from '@/lib/talk/api';
import { useTalkPrefs } from '@/lib/stores/useTalkPrefs';

interface Props {
  topicId: string;
  options: string[];
  /** Optional text follow-up ("Something else? Tell us more"). */
  onTellMore?: () => void;
  /** Admin preview: options are shown but cannot be voted. */
  preview?: boolean;
}

/**
 * Single-select quick poll. One vote per account (the database enforces it; a
 * double tap or retry is treated as the same vote). Totals appear only after
 * she has voted, and never show who voted for what.
 */
export function TopicPoll({ topicId, options, onTellMore, preview = false }: Props) {
  const localVote = useTalkPrefs((s) => s.votes[topicId]);
  const recordVote = useTalkPrefs((s) => s.recordVote);
  const [myVote, setMyVote] = useState<number | null>(localVote ?? null);
  const [results, setResults] = useState<number[] | null>(null);
  const sending = useRef(false);

  useEffect(() => {
    if (preview) return;
    let alive = true;
    (async () => {
      const vote = localVote ?? (await fetchMyVote(topicId));
      if (!alive) return;
      if (vote !== null && vote !== undefined) {
        setMyVote(vote);
        const r = await fetchPollResults(topicId, options.length);
        if (alive) setResults(r);
      }
    })();
    return () => { alive = false; };
  }, [topicId]);

  async function vote(index: number) {
    if (preview || myVote !== null || sending.current) return;
    sending.current = true;
    setMyVote(index);
    recordVote(topicId, index);
    const ok = await castPollVote(topicId, index);
    if (ok) {
      trackTalkEvent('poll_vote', topicId);
      setResults(await fetchPollResults(topicId, options.length));
    }
    sending.current = false;
  }

  const total = results ? results.reduce((a, b) => a + b, 0) : 0;

  return (
    <View style={styles.wrap} accessibilityRole="radiogroup">
      {options.map((opt, i) => {
        const chosen = myVote === i;
        const count = results?.[i] ?? 0;
        const pct = total > 0 ? Math.round((count / total) * 100) : 0;
        return (
          <Pressable
            key={i}
            onPress={() => vote(i)}
            disabled={myVote !== null}
            style={[styles.option, chosen && styles.optionChosen]}
            accessibilityRole="radio"
            accessibilityState={{ checked: chosen, disabled: myVote !== null }}
            accessibilityLabel={myVote !== null && results ? `${opt}, ${pct} percent` : opt}
          >
            {myVote !== null && results ? <View style={[styles.bar, { width: `${pct}%` }]} /> : null}
            <Text style={[styles.optionText, chosen && styles.optionTextChosen]}>
              {chosen ? '✓ ' : ''}{opt}
            </Text>
            {myVote !== null && results ? <Text style={styles.pct}>{pct}%</Text> : null}
          </Pressable>
        );
      })}
      {myVote !== null && (
        <View style={styles.footer}>
          <Text style={styles.note}>
            {results ? `${total} ${total === 1 ? 'vote' : 'votes'} · only totals are shown` : 'Thanks — your vote is in.'}
          </Text>
          {onTellMore && (
            <Pressable onPress={onTellMore} hitSlop={8} accessibilityRole="button">
              <Text style={styles.more}>Tell us more →</Text>
            </Pressable>
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 8 },
  option: {
    minHeight: 44,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#C9D9BA',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    overflow: 'hidden',
  },
  optionChosen: { borderColor: dash.sageDeep },
  bar: { ...StyleSheet.absoluteFillObject, right: undefined, backgroundColor: '#DCE8D0' },
  optionText: { flex: 1, fontSize: 14, color: dash.ink, fontWeight: '600' },
  optionTextChosen: { color: dash.sageDeep, fontWeight: '800' },
  pct: { fontSize: 13, fontWeight: '800', color: dash.sageDeep },
  footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  note: { flex: 1, fontSize: 12, color: dash.inkSoft },
  more: { fontSize: 13, fontWeight: '800', color: dash.sageDeep },
});
