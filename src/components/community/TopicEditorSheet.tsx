import { useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { DateField } from '@/components/ui';
import { dash, spacing } from '@/theme';
import type { TopicFormat, TopicPhaseTag } from '@/types/models';
import { saveTopic, validateTopicDraft, type AdminTopic, type TopicDraft, type TopicStatus } from '@/lib/talk/api';
import { WeeklyTopicCard } from './WeeklyTopicCard';

interface Props {
  /** Edit this topic; omit to create a new one. */
  topic?: AdminTopic | null;
  onClose: () => void;
  onSaved: () => void;
}

const PHASES: { key: TopicPhaseTag; label: string }[] = [
  { key: 'all', label: 'All phases' },
  { key: 'menstrual', label: 'Menstrual' },
  { key: 'follicular', label: 'Follicular' },
  { key: 'ovulation', label: 'Ovulatory window' },
  { key: 'luteal', label: 'Luteal' },
];

const FORMATS: { key: TopicFormat; label: string }[] = [
  { key: 'text', label: 'Text answers' },
  { key: 'text_poll', label: 'Text + optional poll' },
  { key: 'poll_text', label: 'Poll + text' },
  { key: 'poll', label: 'Poll only' },
];

const STATUSES: { key: TopicStatus; label: string }[] = [
  { key: 'draft', label: 'Draft' },
  { key: 'in_review', label: 'In review' },
  { key: 'scheduled', label: 'Scheduled' },
  { key: 'live', label: 'Live' },
  { key: 'paused', label: 'Paused' },
];

const CATEGORIES = ['Work & productivity', 'Food', 'Relationships', 'Body image', 'Mental load', 'Sleep & energy', 'Self-care', 'Health awareness', 'Fun'];

/** yyyy-mm-dd + HH:MM (local) → ISO timestamp; null when no date. */
export function toTimestamp(date: string | null, time: string): string | null {
  if (!date) return null;
  const m = /^(\d{1,2}):(\d{2})$/.exec(time.trim());
  const [h, min] = m ? [Math.min(23, Number(m[1])), Math.min(59, Number(m[2]))] : [9, 0];
  const [y, mo, d] = date.split('-').map(Number);
  return new Date(y, mo - 1, d, h, min, 0, 0).toISOString();
}

function splitTimestamp(iso: string | null): { date: string | null; time: string } {
  if (!iso) return { date: null, time: '09:00' };
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return { date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, time: `${pad(d.getHours())}:${pad(d.getMinutes())}` };
}

/**
 * Admin topic editor: create or edit a Talk topic with every field from the
 * content model, preview the card, and schedule it — no app release needed.
 */
export function TopicEditorSheet({ topic, onClose, onSaved }: Props) {
  const start = splitTimestamp(topic?.startsAt ?? null);
  const end = splitTimestamp(topic?.endsAt ?? null);
  const [title, setTitle] = useState(topic?.title ?? '');
  const [body, setBody] = useState(topic?.body ?? '');
  const [category, setCategory] = useState(topic?.category ?? '');
  const [tags, setTags] = useState<TopicPhaseTag[]>(topic?.phaseTags?.length ? topic.phaseTags : ['all']);
  const [format, setFormat] = useState<TopicFormat>(topic?.format ?? 'text');
  const [options, setOptions] = useState<string[]>(
    topic?.pollOptions?.length ? [...topic.pollOptions] : ['', '', 'Something else'],
  );
  const [status, setStatus] = useState<TopicStatus>(topic?.status && topic.status !== 'archived' ? topic.status : 'draft');
  const [startDate, setStartDate] = useState<string | null>(start.date);
  const [startTime, setStartTime] = useState(start.time);
  const [endDate, setEndDate] = useState<string | null>(end.date);
  const [endTime, setEndTime] = useState(end.time);
  const [comments, setComments] = useState(topic?.commentsEnabled !== false);
  const [anon, setAnon] = useState(topic?.allowAnonymous !== false);
  const [pinned, setPinned] = useState(!!topic?.isPinned);
  const [preview, setPreview] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const draft: TopicDraft = {
    id: topic?.id,
    title,
    body,
    category,
    phaseTags: tags,
    format,
    pollOptions: options,
    status,
    startsAt: toTimestamp(startDate, startTime),
    endsAt: toTimestamp(endDate, endTime),
    commentsEnabled: comments,
    allowAnonymous: anon,
    pinned,
  };
  const problems = validateTopicDraft(draft);

  function toggleTag(key: TopicPhaseTag) {
    setTags((cur) => {
      if (key === 'all') return ['all'];
      const base = cur.filter((t) => t !== 'all');
      const next = base.includes(key) ? base.filter((t) => t !== key) : [...base, key];
      return next.length ? next : ['all'];
    });
  }

  async function save() {
    setSaving(true);
    setError(null);
    const res = await saveTopic(draft);
    setSaving(false);
    if (!res.ok) {
      setError(res.error ?? 'Could not save.');
      return;
    }
    onSaved();
    onClose();
  }

  return (
    <Modal visible animationType="slide" transparent onRequestClose={onClose}>
      <KeyboardAvoidingView style={styles.overlay} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <Text style={styles.title} accessibilityRole="header">{topic ? 'Edit topic' : 'New topic'}</Text>
            <TouchableOpacity onPress={onClose} hitSlop={12} accessibilityLabel="Close">
              <Text style={styles.close}>✕</Text>
            </TouchableOpacity>
          </View>

          <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
            {preview ? (
              <>
                <Text style={styles.label}>Preview — how members will see it</Text>
                <WeeklyTopicCard
                  topic={{
                    id: topic?.id ?? 'preview',
                    title: title || 'Your question',
                    body: body || null,
                    isActive: true,
                    weekStart: null,
                    createdAt: new Date().toISOString(),
                    category: category || null,
                    phaseTags: tags,
                    format,
                    pollOptions: format === 'text' ? null : options.map((o) => o.trim()).filter(Boolean),
                    isPinned: pinned,
                    commentsEnabled: comments,
                    allowAnonymous: anon,
                  }}
                  replyCount={0}
                  onReply={() => {}}
                  preview
                />
              </>
            ) : (
              <>
                <Field label="Question (shown on the card)">
                  <TextInput style={styles.input} value={title} onChangeText={setTitle} placeholder="What makes a difficult day easier for you?" placeholderTextColor={dash.muted} multiline maxLength={160} accessibilityLabel="Question" />
                </Field>
                <Field label="Supporting line (optional)">
                  <TextInput style={styles.input} value={body} onChangeText={setBody} placeholder="One or two short sentences of context." placeholderTextColor={dash.muted} multiline maxLength={240} accessibilityLabel="Supporting line" />
                </Field>
                <Field label="Category">
                  <TextInput style={styles.input} value={category} onChangeText={setCategory} placeholder="e.g. Self-care" placeholderTextColor={dash.muted} accessibilityLabel="Category" />
                  <View style={styles.chips}>
                    {CATEGORIES.map((c) => (
                      <Chip key={c} label={c} on={category === c} onPress={() => setCategory(c)} />
                    ))}
                  </View>
                </Field>
                <Field label="Phase tags (one or more)">
                  <View style={styles.chips}>
                    {PHASES.map((p) => (
                      <Chip key={p.key} label={p.label} on={tags.includes(p.key)} onPress={() => toggleTag(p.key)} />
                    ))}
                  </View>
                  <Text style={styles.hint}>All phases = shown to everyone, including members without cycle data.</Text>
                </Field>
                <Field label="Format">
                  <View style={styles.chips}>
                    {FORMATS.map((f) => (
                      <Chip key={f.key} label={f.label} on={format === f.key} onPress={() => setFormat(f.key)} />
                    ))}
                  </View>
                </Field>
                {format !== 'text' && (
                  <Field label="Poll options (2–5, short)">
                    {options.map((o, i) => (
                      <View key={i} style={styles.optionRow}>
                        <TextInput
                          style={[styles.input, { flex: 1 }]}
                          value={o}
                          onChangeText={(v) => setOptions((cur) => cur.map((x, j) => (j === i ? v : x)))}
                          placeholder={`Option ${i + 1}`}
                          placeholderTextColor={dash.muted}
                          maxLength={40}
                          accessibilityLabel={`Poll option ${i + 1}`}
                        />
                        {options.length > 2 && (
                          <Pressable onPress={() => setOptions((cur) => cur.filter((_, j) => j !== i))} hitSlop={8} accessibilityLabel={`Remove option ${i + 1}`}>
                            <Text style={styles.remove}>✕</Text>
                          </Pressable>
                        )}
                      </View>
                    ))}
                    {options.length < 5 && (
                      <Pressable onPress={() => setOptions((cur) => [...cur, ''])} hitSlop={8}>
                        <Text style={styles.link}>+ Add option</Text>
                      </Pressable>
                    )}
                    <Text style={styles.hint}>Add “Something else” or “Prefer not to say” where it fits. Results are shown only after voting.</Text>
                  </Field>
                )}
                <Field label="Status">
                  <View style={styles.chips}>
                    {STATUSES.map((st) => (
                      <Chip key={st.key} label={st.label} on={status === st.key} onPress={() => setStatus(st.key)} />
                    ))}
                  </View>
                </Field>
                <Field label="Start (optional — required when Scheduled)">
                  <View style={styles.dateRow}>
                    <View style={{ flex: 1 }}>
                      <DateField label="" value={startDate} onChange={setStartDate} placeholder="Start date" />
                    </View>
                    <TextInput style={[styles.input, styles.time]} value={startTime} onChangeText={setStartTime} placeholder="09:00" placeholderTextColor={dash.muted} accessibilityLabel="Start time" />
                  </View>
                  {startDate && (
                    <Pressable onPress={() => setStartDate(null)}>
                      <Text style={styles.link}>Clear start</Text>
                    </Pressable>
                  )}
                </Field>
                <Field label="End (optional)">
                  <View style={styles.dateRow}>
                    <View style={{ flex: 1 }}>
                      <DateField label="" value={endDate} onChange={setEndDate} placeholder="End date" />
                    </View>
                    <TextInput style={[styles.input, styles.time]} value={endTime} onChangeText={setEndTime} placeholder="21:00" placeholderTextColor={dash.muted} accessibilityLabel="End time" />
                  </View>
                  {endDate && (
                    <Pressable onPress={() => setEndDate(null)}>
                      <Text style={styles.link}>Clear end</Text>
                    </Pressable>
                  )}
                  <Text style={styles.hint}>Times are in your phone's time zone. After the end, answers stay readable in the feed.</Text>
                </Field>
                <Toggle label="Written answers allowed" value={comments} onChange={setComments} />
                <Toggle label="Anonymous answers allowed" value={anon} onChange={setAnon} />
                <Toggle label="Pin for everyone (replaces any pinned topic)" value={pinned} onChange={setPinned} />
              </>
            )}
            {(error || (problems.length > 0 && !preview)) && (
              <Text style={styles.error}>{error ?? problems[0]}</Text>
            )}
          </ScrollView>

          <View style={styles.footer}>
            <TouchableOpacity style={styles.secondary} onPress={() => setPreview((p) => !p)} accessibilityRole="button">
              <Text style={styles.secondaryText}>{preview ? 'Back to editing' : 'Preview'}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.primary, (saving || problems.length > 0) && { opacity: 0.5 }]}
              onPress={save}
              disabled={saving || problems.length > 0}
              accessibilityRole="button"
            >
              <Text style={styles.primaryText}>{saving ? 'Saving…' : 'Save'}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={styles.label}>{label}</Text>
      {children}
    </View>
  );
}

function Chip({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      style={[styles.chip, on && styles.chipOn]}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: on }}
    >
      <Text style={[styles.chipText, on && styles.chipTextOn]}>{label}</Text>
    </Pressable>
  );
}

function Toggle({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <View style={styles.toggle}>
      <Text style={styles.toggleText}>{label}</Text>
      <Switch value={value} onValueChange={onChange} accessibilityLabel={label} trackColor={{ true: dash.sage, false: dash.line }} thumbColor="#FFFFFF" />
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.35)' },
  sheet: {
    backgroundColor: dash.bg,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: '94%',
    paddingTop: spacing.lg,
  },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: spacing.xl, paddingBottom: 8 },
  title: { fontSize: 18, fontWeight: '800', color: dash.ink },
  close: { fontSize: 16, color: dash.inkSoft },
  content: { paddingHorizontal: spacing.xl, paddingBottom: 16, gap: 16 },
  label: { fontSize: 13, fontWeight: '800', color: dash.ink },
  hint: { fontSize: 12, color: dash.inkSoft, lineHeight: 17 },
  input: {
    backgroundColor: dash.card,
    borderWidth: 1,
    borderColor: dash.line,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14.5,
    color: dash.ink,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { borderWidth: 1, borderColor: dash.line, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7, backgroundColor: dash.card },
  chipOn: { backgroundColor: dash.sageDeep, borderColor: dash.sageDeep },
  chipText: { fontSize: 12.5, fontWeight: '700', color: dash.ink },
  chipTextOn: { color: '#FFFFFF' },
  optionRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  remove: { fontSize: 15, color: dash.inkSoft, padding: 4 },
  link: { fontSize: 13, fontWeight: '700', color: dash.sageDeep },
  dateRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  time: { width: 80, textAlign: 'center' },
  toggle: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  toggleText: { flex: 1, fontSize: 14, color: dash.ink, fontWeight: '600' },
  error: { fontSize: 13, color: '#B5472A', fontWeight: '700' },
  footer: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: spacing.xl,
    paddingTop: 10,
    paddingBottom: Platform.OS === 'ios' ? 32 : spacing.lg,
    borderTopWidth: 1,
    borderTopColor: dash.line,
  },
  secondary: { flex: 1, borderWidth: 1, borderColor: dash.line, borderRadius: 14, paddingVertical: 13, alignItems: 'center' },
  secondaryText: { fontSize: 14.5, fontWeight: '700', color: dash.ink },
  primary: { flex: 1, backgroundColor: dash.sageDeep, borderRadius: 14, paddingVertical: 13, alignItems: 'center' },
  primaryText: { color: '#FFFFFF', fontWeight: '800', fontSize: 14.5 },
});
