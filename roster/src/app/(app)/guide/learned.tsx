// What Collavue Guide has learned in this workspace: what the team told it, answers they taught
// or liked, what it looked up on the web, questions it could not answer, and how the team writes.
import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { GuideOrb } from '../../../components/brand';
import { BackRow, Screen } from '../../../components/chrome';
import { showDialog } from '../../../components/dialog';
import { Button, Card, Pill } from '../../../components/ui';
import { fmtShort } from '../../../lib/format';
import { autoRepliesOf } from '../../../store/assistant';
import {
  addLearned,
  addMemories,
  describeStyle,
  dismissUnanswered,
  EMPTY_LEARNING,
  extractMemories,
  forgetLearned,
  forgetMemories,
  learningOf,
  memoryKind,
  replyStyle,
  WEB_FRESH_MS,
} from '../../../store/learning';
import { useNow, useStore } from '../../../store/store';
import { siteOf } from '../../../store/web';
import { colors, radius, space, type } from '../../../theme';

export default function LearnedScreen() {
  const { state, actions, showToast } = useStore();
  const now = useNow();
  const g = learningOf(state);
  const st = replyStyle(state);
  const [fact, setFact] = useState('');
  const [teachFor, setTeachFor] = useState<string | null>(null);
  const [answer, setAnswer] = useState('');
  const auto = autoRepliesOf(state);
  const team = g.learned.filter((l) => l.source !== 'web');
  const web = g.learned.filter((l) => l.source === 'web');

  function addFact() {
    const text = fact.trim();
    if (!text) return;
    const found = extractMemories(text).memories;
    const items = found.length ? found : [{ text, kind: memoryKind(text) }];
    actions.updateGuide((cur) => addMemories(cur, items, now).guide);
    setFact('');
    showToast({ icon: 'check', title: 'Guide will remember that' });
  }

  return (
    <Screen header={false}>
      <BackRow label="What Guide has learned" icon={<GuideOrb size={22} />} />

      <Text style={[type.small, { marginBottom: space.md, color: colors.text }]}>
        Collavue Guide learns from your team and from what it looks up on the web, and uses it in
        every answer, brief and reply. It doesn’t retrain the AI model, and nothing here is shared
        with other brands.
      </Text>

      <View style={s.stats} testID="learned-stats">
        <Stat value={g.memories.length} label="things told" />
        <Stat value={team.length} label="team answers" />
        <Stat value={web.length} label="from the web" />
        <Stat value={g.asked} label="questions" />
      </View>

      {/* ── Told ─────────────────────────────────────────── */}
      <Text style={s.label}>What you told Guide</Text>
      <Card style={{ marginBottom: space.lg }}>
        {g.memories.length ? (
          g.memories.map((m, i) => (
            <View key={m.id} style={[s.row, i > 0 && s.rowBorder]} testID={`learned-memory-${i}`}>
              <Ionicons
                name={m.kind === 'style' ? 'chatbubble-ellipses-outline' : 'bookmark-outline'}
                size={18}
                color={m.kind === 'style' ? colors.accent : colors.primary}
                style={{ marginTop: 2 }}
              />
              <View style={{ flex: 1 }}>
                <Text style={type.body}>{m.text}</Text>
                <Text style={type.tiny}>
                  {m.kind === 'style' ? 'How to write replies' : 'About your brand'} ·{' '}
                  {fmtShort(m.at)}
                </Text>
              </View>
              <Pressable
                testID={`learned-forget-${i}`}
                accessibilityRole="button"
                accessibilityLabel={`Forget: ${m.text}`}
                onPress={() => actions.updateGuide((cur) => forgetMemories(cur, [m.id]))}
                hitSlop={10}
              >
                <Ionicons name="close-circle-outline" size={22} color={colors.textMuted} />
              </Pressable>
            </View>
          ))
        ) : (
          <Text style={type.small}>
            Nothing yet. Tell Guide things in the chat, for example “We never pay more than ₹10,000
            a reel” or “Sign off as Priya, June Street Café”.
          </Text>
        )}
        <View style={s.addRow}>
          <TextInput
            testID="learned-input"
            value={fact}
            onChangeText={setFact}
            placeholder="Tell Guide something to remember"
            placeholderTextColor={colors.textMuted}
            onSubmitEditing={addFact}
            returnKeyType="done"
            style={s.input}
          />
          <Pressable
            testID="learned-add"
            accessibilityRole="button"
            accessibilityLabel="Remember"
            disabled={!fact.trim()}
            onPress={addFact}
            style={[s.addBtn, !fact.trim() && { opacity: 0.45 }]}
          >
            <Ionicons name="add" size={22} color={colors.white} />
          </Pressable>
        </View>
      </Card>

      {/* ── Style ────────────────────────────────────────── */}
      <Text style={s.label}>How you write to creators</Text>
      <Card style={{ marginBottom: space.lg }} testID="learned-style">
        <Text style={[type.small, { marginBottom: 6 }]}>
          Learned from {st.samples} replies your team sent
          {st.rules.length
            ? ` and ${st.rules.length} rule${st.rules.length > 1 ? 's' : ''} you gave`
            : ''}
          . Suggested replies and auto-replies follow it.
        </Text>
        {describeStyle(st).map((line) => (
          <View key={line} style={s.bullet}>
            <Ionicons name="checkmark" size={16} color={colors.success} />
            <Text style={[type.body, { flex: 1 }]}>{line}</Text>
          </View>
        ))}
        <Pressable
          testID="learned-auto"
          accessibilityRole="button"
          onPress={() => router.push('/auto-replies')}
          style={({ pressed }) => [s.link, pressed && { opacity: 0.7 }]}
        >
          <Ionicons name="flash-outline" size={16} color={colors.primary} />
          <Text style={s.linkText}>
            Auto-replies:{' '}
            {auto.on ? (auto.mode === 'send' ? 'on, sending' : 'on, drafting') : 'off'}
          </Text>
          <Ionicons name="chevron-forward" size={16} color={colors.primary} />
        </Pressable>
      </Card>

      {/* ── Learned answers ─────────────────────────────── */}
      <Text style={s.label}>Answers your team taught or liked</Text>
      <Card style={{ marginBottom: space.lg }}>
        {team.length ? (
          team.map((l, i) => (
            <View key={l.id} style={[s.row, i > 0 && s.rowBorder]} testID={`learned-answer-${i}`}>
              <View style={{ flex: 1 }}>
                <View
                  style={{ flexDirection: 'row', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}
                >
                  <Pill
                    label={l.source === 'taught' ? 'Taught' : 'Liked'}
                    tone={l.source === 'taught' ? 'accent' : 'green'}
                  />
                  {l.uses ? <Text style={type.tiny}>used {l.uses}×</Text> : null}
                </View>
                <Text style={[type.body, { fontWeight: '700', marginTop: 4 }]}>{l.question}</Text>
                <Text style={type.small} numberOfLines={3}>
                  {l.answer.replace(/\*\*/g, '')}
                </Text>
              </View>
              <Pressable
                testID={`learned-answer-forget-${i}`}
                accessibilityRole="button"
                accessibilityLabel={`Forget the answer to ${l.question}`}
                onPress={() => actions.updateGuide((cur) => forgetLearned(cur, l.id))}
                hitSlop={10}
              >
                <Ionicons name="close-circle-outline" size={22} color={colors.textMuted} />
              </Pressable>
            </View>
          ))
        ) : (
          <Text style={type.small}>
            Tap 👍 on an AI answer to keep it, or 👎 to write the answer your team wants. Guide
            reuses them when anyone asks the same thing in other words.
          </Text>
        )}
      </Card>

      {/* ── From the web ─────────────────────────────────── */}
      <Text style={s.label}>Looked up on the web</Text>
      <Card style={{ marginBottom: space.lg }} testID="learned-web">
        {web.length ? (
          web.map((l, i) => {
            const fresh = now - l.at < WEB_FRESH_MS;
            return (
              <View key={l.id} style={[s.row, i > 0 && s.rowBorder]} testID={`learned-web-${i}`}>
                <Ionicons
                  name="globe-outline"
                  size={18}
                  color={colors.accent}
                  style={{ marginTop: 2 }}
                />
                <View style={{ flex: 1 }}>
                  <Text style={[type.body, { fontWeight: '700' }]}>{l.question}</Text>
                  <Text style={type.small} numberOfLines={3}>
                    {l.answer.replace(/\*\*/g, '')}
                  </Text>
                  {l.links?.map((link) => (
                    <Pressable
                      key={link.url}
                      accessibilityRole="link"
                      onPress={() =>
                        link.url.startsWith('https://') &&
                        void Linking.openURL(link.url).catch(() => {})
                      }
                      hitSlop={4}
                    >
                      <Text style={s.webLink} numberOfLines={1}>
                        {link.title} · {siteOf(link.url)}
                      </Text>
                    </Pressable>
                  ))}
                  <Text style={type.tiny}>
                    {fmtShort(l.at)} ·{' '}
                    {fresh ? 'reused for similar questions' : 'will look it up again next time'}
                    {l.uses ? ` · used ${l.uses}×` : ''}
                  </Text>
                </View>
                <Pressable
                  testID={`learned-web-forget-${i}`}
                  accessibilityRole="button"
                  accessibilityLabel={`Forget what the web said about ${l.question}`}
                  onPress={() => actions.updateGuide((cur) => forgetLearned(cur, l.id))}
                  hitSlop={10}
                >
                  <Ionicons name="close-circle-outline" size={22} color={colors.textMuted} />
                </Pressable>
              </View>
            );
          })
        ) : (
          <Text style={type.small}>
            When Guide looks something up on the web, it keeps the answer and its sources here for a
            few days, so the next person who asks gets it at once. Tap 👍 on a web answer to keep it
            for good.
          </Text>
        )}
      </Card>

      {/* ── Unanswered ───────────────────────────────────── */}
      <Text style={s.label}>Questions without a guide note</Text>
      <Card style={{ marginBottom: space.lg }}>
        {g.unanswered.length ? (
          g.unanswered.map((u, i) => (
            <View
              key={u.id}
              style={[
                s.row,
                i > 0 && s.rowBorder,
                { flexDirection: 'column', alignItems: 'stretch' },
              ]}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Ionicons name="help-circle-outline" size={18} color={colors.pro} />
                <Text style={[type.body, { flex: 1 }]}>{u.question}</Text>
              </View>
              {teachFor === u.id ? (
                <View style={{ marginTop: 8, gap: 8 }}>
                  <TextInput
                    testID="learned-teach-input"
                    value={answer}
                    onChangeText={setAnswer}
                    placeholder="Your team’s answer"
                    placeholderTextColor={colors.textMuted}
                    multiline
                    style={[s.input, { minHeight: 70, textAlignVertical: 'top' }]}
                  />
                  <View style={{ flexDirection: 'row', gap: 8, justifyContent: 'flex-end' }}>
                    <Button
                      small
                      variant="ghost"
                      label="Cancel"
                      onPress={() => setTeachFor(null)}
                    />
                    <Button
                      testID="learned-teach-save"
                      small
                      label="Teach Guide"
                      icon="school-outline"
                      disabled={!answer.trim()}
                      onPress={() => {
                        actions.updateGuide((cur) =>
                          addLearned(
                            cur,
                            {
                              question: u.question,
                              answer: answer.trim(),
                              audience: 'brand',
                              source: 'taught',
                            },
                            now,
                          ),
                        );
                        setTeachFor(null);
                        setAnswer('');
                        showToast({ icon: 'check', title: 'Guide learned the answer' });
                      }}
                    />
                  </View>
                </View>
              ) : (
                <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
                  <Button
                    testID={`learned-teach-${i}`}
                    small
                    variant="secondary"
                    label="Answer it"
                    icon="create-outline"
                    onPress={() => {
                      setTeachFor(u.id);
                      setAnswer('');
                    }}
                  />
                  <Button
                    small
                    variant="ghost"
                    label="Dismiss"
                    onPress={() => actions.updateGuide((cur) => dismissUnanswered(cur, u.id))}
                  />
                </View>
              )}
            </View>
          ))
        ) : (
          <Text style={type.small}>
            None. When someone asks something the guide notes don’t cover, it shows up here so your
            team can answer it, or BrainADZ can add a note in Google Drive.
          </Text>
        )}
      </Card>

      <Button
        testID="learned-reset"
        variant="danger"
        label="Forget everything Guide learned"
        icon="trash-outline"
        disabled={!g.memories.length && !g.learned.length && !g.unanswered.length && !g.asked}
        onPress={() =>
          showDialog({
            title: 'Forget everything?',
            body: 'Guide forgets what your team told it, the answers it learned and the questions it logged. How you write replies is still learned from the messages you send.',
            actions: [
              { label: 'Cancel', style: 'cancel' },
              {
                label: 'Forget everything',
                style: 'destructive',
                onPress: () => {
                  actions.updateGuide(() => EMPTY_LEARNING);
                  showToast({ icon: 'check', title: 'Guide’s learning cleared' });
                },
              },
            ],
          })
        }
      />
      <View style={{ height: space.xl }} />
    </Screen>
  );
}

function Stat({ value, label }: { value: number; label: string }) {
  return (
    <View style={s.stat}>
      <Text style={s.statValue}>{value}</Text>
      <Text style={type.tiny}>{label}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  stats: { flexDirection: 'row', gap: 8, marginBottom: space.lg },
  stat: {
    flex: 1,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingVertical: 10,
    alignItems: 'center',
  },
  statValue: { fontSize: 22, fontWeight: '900', color: colors.primary },
  label: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginBottom: 8,
  },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingVertical: 10 },
  webLink: { fontSize: 13, color: colors.accentText, fontWeight: '700', marginTop: 3 },
  rowBorder: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  bullet: { flexDirection: 'row', gap: 8, alignItems: 'flex-start', paddingVertical: 3 },
  addRow: { flexDirection: 'row', gap: 8, marginTop: 10, alignItems: 'center' },
  input: {
    flex: 1,
    minHeight: 42,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 15,
    color: colors.text,
    backgroundColor: colors.surface,
  },
  addBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  link: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 10 },
  linkText: { color: colors.primary, fontWeight: '800', fontSize: 14.5, flex: 1 },
});
