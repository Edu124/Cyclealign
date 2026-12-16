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
 * Single-select quick poll. One vote per account (the database enforces it);
 * she can tap another option to change it. Totals appear only after she has
 * voted, and never show who voted for what. If saving fails the poll unlocks
 * again with a short message — it never shows a vote that wasn't counted.
 */
export function TopicPoll({ topicId, options, onTellMore, preview = false }: Props) {
  const localVote = useTalkPrefs((s) => s.votes[topicId]);
  const recordVote = useTalkPrefs((s) => s.recordVote);
  const forgetVote = useTalkPrefs((s) => s.forgetVote);
  const [error, setError] = useState<string | null>(null);
  const [myVote, setMyVote] = useState<number | null>(localVote ?? null);
  const [results, setResults] = useState<number[] | null>(null);
  const sending = useRef(false);

  useEffect(() => {
    if (preview) return;
    let alive = true;
    (async () => {
      // The server is the truth: an earlier vote that never saved (offline,
      // old app bug) must not leave the poll locked on this phone.
      const server = await fetchMyVote(topicId);
      if (!alive) return;
      if (server === null && localVote !== undefined) {
        forgetVote(topicId);
        setMyVote(null);
      }
      const vote = server;
      if (vote !== null && vote !== undefined) {
        setMyVote(vote);
        const r = await fetchPollResults(topicId, options.length);
        if (alive) setResults(r);
      }
    })();
    return () => { alive = false; };
  }, [topicId]);

  async function vote(index: number) {
    if (preview || sending.current || index === myVote) return;
    sending.current = true;
    const previous = myVote;
    setError(null);
    setMyVote(index);
    const result = await castPollVote(topicId, index, previous !== null);
    if (result === 'ok') {
      recordVote(topicId, index);
      if (previous === null) trackTalkEvent('poll_vote', topicId);
      setResults(await fetchPollResults(topicId, options.length));
    } else {
      // Not saved: put things back exactly as they were.
      setMyVote(previous);
      if (previous === null) forgetVote(topicId);
      setError(
        result === 'change_unavailable'
          ? 'Changing a vote isn’t available yet — your first vote is counted.'
          : 'Your vote didn’t go through. Check your connection and tap again.',
      );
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
            disabled={preview}
            style={[styles.option, chosen && styles.optionChosen]}
            accessibilityRole="radio"
            accessibilityState={{ checked: chosen }}
            accessibilityLabel={myVote !== null && results ? `${opt}, ${pct} percent` : opt}
          >
            {myVote !== null && results ? (
              // Full-width track with no padding, so 100% really fills the row.
              <View style={styles.track} pointerEvents="none">
                <View style={[styles.bar, { width: `${pct}%` }]} />
              </View>
            ) : null}
            <Text style={[styles.optionText, chosen && styles.optionTextChosen]}>
              {chosen ? '✓ ' : ''}{opt}
            </Text>
            {myVote !== null && results ? <Text style={styles.pct}>{pct}%</Text> : null}
          </Pressable>
        );
      })}
      {error && <Text style={styles.error}>{error}</Text>}
      {myVote !== null && (
        <View style={styles.footer}>
          <Text style={styles.note}>
            {results
              ? `${total} ${total === 1 ? 'vote' : 'votes'} · only totals are shown · tap another option to change your vote`
              : 'Thanks — your vote is in.'}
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
  track: { ...StyleSheet.absoluteFillObject },
  bar: { height: '100%', backgroundColor: '#DCE8D0' },
  error: { fontSize: 12.5, color: '#B4532A', fontWeight: '600' },
  optionText: { flex: 1, fontSize: 14, color: dash.ink, fontWeight: '600' },
  optionTextChosen: { color: dash.sageDeep, fontWeight: '800' },
  pct: { fontSize: 13, fontWeight: '800', color: dash.sageDeep },
  footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  note: { flex: 1, fontSize: 12, color: dash.inkSoft },
  more: { fontSize: 13, fontWeight: '800', color: dash.sageDeep },
});
