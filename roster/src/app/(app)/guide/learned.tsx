// What Collavue Guide has learned in this workspace: how it trains itself (its self-check, learned
// phrasings and how often the team likes its answers), what it worked out from the data, what it
// studied by itself, what the team told it, answers they taught or liked, what it looked up on
// the web, what it still has to learn, and how the team writes.
import Ionicons from '@expo/vector-icons/Ionicons';
import { router, type Href } from 'expo-router';
import { useEffect, useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { GuideOrb } from '../../../components/brand';
import { BackRow, Screen } from '../../../components/chrome';
import { showDialog } from '../../../components/dialog';
import { Button, Card, Pill } from '../../../components/ui';
import { fmtShort } from '../../../lib/format';
import { autoRepliesOf } from '../../../store/assistant';
import { articleById, SELF_CHECK } from '../../../store/guide';
import { guideChat, useGuideChat, type GuideContext } from '../../../store/guideChat';
import {
  hideInsight,
  markInsightsSeen,
  showAllInsights,
  unseenInsights,
  visibleInsights,
  workspaceInsights,
} from '../../../store/insights';
import {
  addLearned,
  addMemories,
  byTeam,
  describeStyle,
  dismissUnanswered,
  dueForStudy,
  EMPTY_LEARNING,
  extractMemories,
  forgetLearned,
  forgetMemories,
  forgetRoute,
  keepStudied,
  learningOf,
  likedRate,
  MAX_TRIES,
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
  const team = g.learned.filter(byTeam);
  const web = g.learned.filter((l) => l.source === 'web');
  const studied = g.learned.filter((l) => l.source === 'studied');
  const routes = g.routes ?? [];
  const rate = likedRate(g);
  const chat = useGuideChat();
  const ctx: GuideContext = { state, now, updateGuide: actions.updateGuide };
  const insights = visibleInsights(state, g, now);
  const hidden = workspaceInsights(state, now).length - insights.length;
  // "New" stays on what was new when the screen opened; then it all counts as seen.
  const [fresh] = useState(
    () =>
      new Set(
        Object.keys(g.seenInsights ?? {}).length
          ? unseenInsights(insights, g).map((i) => i.id)
          : [],
      ),
  );
  useEffect(() => {
    if (unseenInsights(insights, g).length)
      actions.updateGuide((cur) => markInsightsSeen(cur, insights));
    // Studies anything that's due while the team looks.
    if (dueForStudy(g, now).length) void guideChat.study(ctx);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function studyNow() {
    const n = await guideChat.study(ctx, { now: true });
    showToast({
      icon: n ? 'check' : 'alert',
      title: n
        ? `Guide studied ${n} question${n > 1 ? 's' : ''} by itself`
        : 'No good answers yet. Guide will try again later.',
    });
  }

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
        Collavue Guide learns from your team, from your data and by itself, and uses it in every
        answer, brief and reply. It doesn’t retrain the AI model, and nothing here is shared with
        other brands.
      </Text>

      <View style={s.stats} testID="learned-stats">
        <Stat value={g.memories.length} label="things told" />
        <Stat value={team.length} label="team answers" />
        <Stat value={g.studied ?? 0} label="self-studied" />
        <Stat value={rate === undefined ? '–' : `${rate}%`} label="answers liked" />
      </View>

      {/* ── Training ─────────────────────────────────────── */}
      <Text style={s.label}>How Guide trains itself</Text>
      <Card style={{ marginBottom: space.lg }} testID="learned-training">
        <View style={s.row}>
          <Ionicons
            name="checkmark-done"
            size={18}
            color={colors.success}
            style={{ marginTop: 2 }}
          />
          <View style={{ flex: 1 }}>
            <Text style={[type.body, { fontWeight: '700' }]}>
              Tests itself on {SELF_CHECK.total} sample questions
            </Text>
            <Text style={type.small} testID="learned-selfcheck">
              Every time it starts, Guide asks itself the sample questions in its {SELF_CHECK.notes}{' '}
              guide notes. {SELF_CHECK.right} found the right note first time; it learned the
              wording of the other {SELF_CHECK.misses.length}
              {SELF_CHECK.fixed === SELF_CHECK.misses.length ? '' : ` (${SELF_CHECK.fixed} fixed)`},
              so they’re answered right too.
            </Text>
          </View>
        </View>
        <View style={[s.row, s.rowBorder]}>
          <Ionicons
            name="thumbs-up-outline"
            size={18}
            color={colors.primary}
            style={{ marginTop: 2 }}
          />
          <View style={{ flex: 1 }}>
            <Text style={[type.body, { fontWeight: '700' }]}>
              {rate === undefined
                ? 'Learns from 👍 and 👎'
                : `Your team liked ${rate}% of rated answers`}
            </Text>
            <Text style={type.small}>
              {rate === undefined
                ? 'Rate answers in the chat. 👍 keeps an answer; 👎 drops it and puts the question on its study list.'
                : `${g.liked} liked, ${g.disliked} not right, from ${g.asked} questions. 👍 keeps an answer; 👎 drops it and puts the question on its study list.`}
            </Text>
          </View>
        </View>
        <View style={[s.row, s.rowBorder]}>
          <Ionicons
            name="school-outline"
            size={18}
            color={colors.accent}
            style={{ marginTop: 2 }}
          />
          <View style={{ flex: 1 }}>
            <Text style={[type.body, { fontWeight: '700' }]}>
              Studies by itself
              {g.studied ? `: ${g.studied} answer${g.studied > 1 ? 's' : ''} so far` : ''}
            </Text>
            <Text style={type.small}>
              Questions it couldn’t answer, or whose answer got 👎, go on its study list. Between
              questions it looks them up with AI, the web and the notes, and saves what it finds for
              you to check.
              {g.lastStudyAt ? ` Last studied ${fmtShort(g.lastStudyAt)}.` : ''}
            </Text>
          </View>
        </View>
        {routes.length ? (
          <View style={[s.rowBorder, { paddingTop: 10 }]} testID="learned-routes">
            <Text style={[type.small, { fontWeight: '800', color: colors.text, marginBottom: 4 }]}>
              Wordings your team taught it ({routes.length})
            </Text>
            {routes.map((r, i) => (
              <View key={r.id} style={s.routeRow} testID={`learned-route-${i}`}>
                <Text style={[type.small, { flex: 1 }]}>
                  “{r.q}” → {articleById(r.article)?.title ?? 'a guide note'}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Forget the wording ${r.q}`}
                  onPress={() => actions.updateGuide((cur) => forgetRoute(cur, r.id))}
                  hitSlop={10}
                >
                  <Ionicons name="close-circle-outline" size={20} color={colors.textMuted} />
                </Pressable>
              </View>
            ))}
          </View>
        ) : null}
      </Card>

      {/* ── Insights ─────────────────────────────────────── */}
      <Text style={s.label}>Worked out from your data</Text>
      <Card style={{ marginBottom: space.lg }} testID="learned-insights">
        {insights.length ? (
          insights.map((i, n) => (
            <View
              key={i.id}
              style={[s.row, n > 0 && s.rowBorder]}
              testID={`learned-insight-${i.id}`}
            >
              <Ionicons name="bulb-outline" size={18} color={colors.pro} style={{ marginTop: 2 }} />
              <View style={{ flex: 1 }}>
                {fresh.has(i.id) ? (
                  <View style={{ flexDirection: 'row', marginBottom: 4 }}>
                    <Pill label="New" tone="violet" />
                  </View>
                ) : null}
                <Text style={type.body}>{i.text}</Text>
                {i.tip ? (
                  <Text style={[type.small, { color: colors.text, marginTop: 3 }]}>{i.tip}</Text>
                ) : null}
                <Text style={[type.tiny, { marginTop: 3 }]}>
                  From {i.evidence.charAt(0).toLowerCase() + i.evidence.slice(1)} ·{' '}
                  {i.confidence === 'high'
                    ? 'sure'
                    : i.confidence === 'medium'
                      ? 'fairly sure'
                      : 'early sign'}
                  {i.pro ? ' · Studio Pro' : ''}
                </Text>
                {i.href ? (
                  <Pressable
                    accessibilityRole="link"
                    onPress={() => router.push(i.href as Href)}
                    hitSlop={4}
                  >
                    <Text style={s.webLink}>Open</Text>
                  </Pressable>
                ) : null}
              </View>
              <Pressable
                testID={`learned-insight-hide-${n}`}
                accessibilityRole="button"
                accessibilityLabel={`Hide: ${i.text}`}
                onPress={() => actions.updateGuide((cur) => hideInsight(cur, i.id))}
                hitSlop={10}
              >
                <Ionicons name="eye-off-outline" size={20} color={colors.textMuted} />
              </Pressable>
            </View>
          ))
        ) : (
          <Text style={type.small}>
            Not enough data yet. As your team records bills, creator codes, drafts and replies,
            Guide works out patterns by itself and lists them here.
          </Text>
        )}
        {hidden > 0 ? (
          <Pressable
            testID="learned-insights-show"
            accessibilityRole="button"
            onPress={() => actions.updateGuide(showAllInsights)}
            style={s.link}
          >
            <Text style={s.linkText}>Show {hidden} hidden</Text>
          </Pressable>
        ) : null}
        <Text style={[type.tiny, { marginTop: 8 }]}>
          Worked out afresh from your data every time, so it keeps up as your team works. Ask Guide
          “What have you noticed?” in the chat.
        </Text>
      </Card>

      {/* ── Studied by itself ────────────────────────────── */}
      {studied.length ? (
        <>
          <Text style={s.label}>Studied by itself, for you to check</Text>
          <Card style={{ marginBottom: space.lg }} testID="learned-studied">
            {studied.map((l, i) => (
              <View
                key={l.id}
                style={[s.row, i > 0 && s.rowBorder]}
                testID={`learned-studied-${i}`}
              >
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
                    <Pill
                      label={
                        l.via === 'ai'
                          ? 'Studied with AI'
                          : l.via === 'web'
                            ? 'Found on the web'
                            : 'From the notes'
                      }
                      tone="violet"
                    />
                    {l.uses ? <Text style={type.tiny}>used {l.uses}×</Text> : null}
                  </View>
                  <Text style={[type.body, { fontWeight: '700', marginTop: 4 }]}>{l.question}</Text>
                  <Text style={type.small} numberOfLines={4}>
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
                  <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
                    <Button
                      testID={`learned-keep-${i}`}
                      small
                      variant="secondary"
                      label="Keep"
                      icon="checkmark"
                      onPress={() => {
                        actions.updateGuide((cur) => keepStudied(cur, l.id));
                        showToast({ icon: 'check', title: 'Kept as a team answer' });
                      }}
                    />
                    <Button
                      testID={`learned-discard-${i}`}
                      small
                      variant="ghost"
                      label="Discard"
                      onPress={() => actions.updateGuide((cur) => forgetLearned(cur, l.id))}
                    />
                  </View>
                </View>
              </View>
            ))}
          </Card>
        </>
      ) : null}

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

      {/* ── Study list ───────────────────────────────────── */}
      <Text style={s.label}>Still to learn</Text>
      <Card style={{ marginBottom: space.lg }} testID="learned-study-list">
        {g.unanswered.length ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 }}>
            <Text style={[type.small, { flex: 1 }]} testID="learned-study-status">
              {chat.studying !== undefined
                ? `Studying “${chat.studying}”…`
                : 'Guide studies these by itself between questions, or answer one yourself.'}
            </Text>
            <Button
              testID="learned-study-now"
              small
              label="Study now"
              icon="school-outline"
              disabled={chat.studying !== undefined}
              onPress={() => void studyNow()}
            />
          </View>
        ) : null}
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
                <Ionicons
                  name={u.reason === 'disliked' ? 'thumbs-down-outline' : 'help-circle-outline'}
                  size={18}
                  color={colors.pro}
                />
                <Text style={[type.body, { flex: 1 }]}>{u.question}</Text>
              </View>
              <Text style={[type.tiny, { marginLeft: 26 }]}>
                {u.reason === 'disliked' ? 'Answer got 👎' : 'Couldn’t answer'} · {fmtShort(u.at)}
                {u.tries
                  ? ` · looked ${u.tries} time${u.tries > 1 ? 's' : ''}${(u.tries ?? 0) >= MAX_TRIES ? ', needs your answer' : ''}`
                  : ''}
              </Text>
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
                              audience: u.audience ?? 'brand',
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
            Nothing left to learn. When Guide can’t answer something, or an answer gets 👎, the
            question shows up here and Guide studies it by itself. You can answer it too, or
            BrainADZ can add a note in Google Drive.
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

function Stat({ value, label }: { value: number | string; label: string }) {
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
  routeRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 4 },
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
