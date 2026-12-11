// Collavue Guide: an assistant for the brand team and the creators they work with. It answers
// like Claude, from the brand's own data, BrainADZ's guide notes and the live web, and between
// questions it studies what it couldn't answer by itself.
import Ionicons from '@expo/vector-icons/Ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type ScrollViewInstance,
} from 'react-native';

import { GuideOrb } from '../../../components/brand';
import { FitCard } from '../../../components/fit';
import { BackRow, Screen } from '../../../components/chrome';
import { RichText } from '../../../components/guide';
import { OptionSheet } from '../../../components/ui';
import { firstName, fmtDate } from '../../../lib/format';
import {
  ARTICLES,
  articleById,
  KNOWLEDGE_UPDATED,
  prepareAi,
  shareText,
  STARTERS,
  TOPICS,
  type GuideAudience,
  type GuideMessage,
} from '../../../store/guide';
import { guideChat, useGuideChat, type GuideContext } from '../../../store/guideChat';
import { unseenInsights, visibleInsights } from '../../../store/insights';
import { dueForStudy, learnedCount, learningOf } from '../../../store/learning';
import { agencyForConversation, creatorById, isCampaignActive } from '../../../store/selectors';
import { useNow, useStore } from '../../../store/store';
import { checkWeb, siteOf } from '../../../store/web';
import { colors, GRADIENT, radius, space, type } from '../../../theme';

const AUDIENCES: { value: GuideAudience; label: string; icon: 'people' | 'business' }[] = [
  { value: 'brand', label: 'For my team', icon: 'people' },
  { value: 'creator', label: 'For agencies', icon: 'business' },
];

export default function GuideScreen() {
  const { q } = useLocalSearchParams<{ q?: string }>();
  const { state, actions } = useStore();
  const now = useNow();
  const ctx: GuideContext = {
    state,
    now,
    updateGuide: actions.updateGuide,
    noteResearch: actions.noteResearch,
  };
  const g = learningOf(state);
  const learned = learnedCount(g);
  const toCheck = g.learned.filter((l) => l.source === 'studied').length;
  const newInsights = unseenInsights(visibleInsights(state, g, now), g).length;
  const due = dueForStudy(g, now).length;
  const chat = useGuideChat();
  const [text, setText] = useState('');
  const [ai, setAi] = useState<boolean | null>(null);
  const [web, setWeb] = useState<boolean | null>(null);
  const [shareFor, setShareFor] = useState<GuideMessage | null>(null);
  const scrollRef = useRef<ScrollViewInstance>(null);
  const asked = useRef<string | undefined>(undefined);
  // Keep the latest question at the top while its answer arrives, so people read
  // the answer from its first line instead of landing at its end.
  const questionY = useRef<Record<string, number>>({});
  const follow = useRef<{ id: string; until: string } | null>(null);
  const lastQuestion = [...chat.messages].reverse().find((m) => m.role === 'user');
  const last = chat.messages[chat.messages.length - 1];
  const followKey = lastQuestion ? `${lastQuestion.id}:${last?.status}` : '';
  const seenKey = useRef('');
  if (followKey !== seenKey.current) {
    seenKey.current = followKey;
    follow.current = lastQuestion ? { id: lastQuestion.id, until: last?.status ?? 'done' } : null;
  }
  function keepQuestionInView() {
    const f = follow.current;
    const y = f ? questionY.current[f.id] : undefined;
    if (!f || y === undefined) return;
    scrollRef.current?.scrollTo({ y: Math.max(0, y - 8), animated: true });
    if (f.until === 'done') follow.current = null;
  }
  const name = state.session ? firstName(state.session.name) : '';

  useEffect(() => {
    let live = true;
    prepareAi().then((sample) => live && setAi(!!sample));
    checkWeb().then((ok) => live && setWeb(ok));
    return () => {
      live = false;
    };
  }, []);

  // Between questions, the Guide studies what it couldn't answer (or got 👎) by itself.
  useEffect(() => {
    if (!chat.busy && due) void guideChat.study(ctx);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chat.busy, due]);

  // A question passed in from another screen ("Ask Guide" links) is asked once.
  useEffect(() => {
    if (q && asked.current !== q) {
      asked.current = q;
      void guideChat.ask(q, ctx);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  function send(question = text) {
    if (!question.trim() || chat.busy) return;
    setText('');
    void guideChat.ask(question, ctx);
  }

  // Quick briefs from the workspace's own data.
  const running = state.campaigns.find((c) => isCampaignActive(c, now));
  const waiting = state.conversations.find((c) => c.unread);
  const briefs = [
    'Brief me on today',
    running ? `How is ${running.name} doing?` : 'Brief me on my campaigns',
    waiting ? `Draft a reply to ${firstName(waiting.contact.name)}` : 'Write a creator brief',
    'Which agency is best for us?',
    'What have you noticed in our data?',
  ];

  // Threads with an agency, newest first: where an answer can be sent.
  const conversations = state.conversations
    .filter((c) => agencyForConversation(state, c))
    .sort((a, b) => b.updatedAt - a.updatedAt);

  const composer = (
    <View>
      <View style={s.composer}>
        <TextInput
          testID="guide-input"
          value={text}
          onChangeText={setText}
          placeholder={
            chat.audience === 'creator' ? 'Ask about reels, rates, kits…' : 'Ask anything…'
          }
          placeholderTextColor={colors.textMuted}
          multiline
          {...(Platform.OS === 'web' ? { numberOfLines: 1 } : null)}
          onSubmitEditing={() => send()}
          blurOnSubmit
          returnKeyType="send"
          style={s.input}
        />
        {chat.busy ? (
          <Pressable
            testID="guide-stop"
            accessibilityRole="button"
            accessibilityLabel="Stop answering"
            onPress={() => guideChat.stop()}
            style={[s.send, s.stop]}
          >
            <View style={s.stopSquare} />
          </Pressable>
        ) : (
          <Pressable
            testID="guide-send"
            accessibilityRole="button"
            accessibilityLabel="Ask"
            onPress={() => send()}
            disabled={!text.trim()}
            style={{ opacity: text.trim() ? 1 : 0.45 }}
          >
            <LinearGradient
              colors={GRADIENT}
              start={{ x: 0, y: 1 }}
              end={{ x: 1, y: 0 }}
              style={s.send}
            >
              <Ionicons name="arrow-up" size={22} color={colors.white} />
            </LinearGradient>
          </Pressable>
        )}
      </View>
      <Text style={s.disclaimer}>
        AI can make mistakes. Check important facts. Not legal or tax advice.
      </Text>
    </View>
  );

  return (
    <Screen scroll={false} header={false} footer={composer}>
      <View style={s.headerWrap}>
        <BackRow
          label="Collavue Guide"
          icon={<GuideOrb size={22} />}
          right={
            <View style={{ flexDirection: 'row', gap: 6 }}>
              <Pressable
                testID="guide-learned"
                accessibilityRole="button"
                accessibilityLabel={`What Guide has learned, ${learned} things`}
                onPress={() => router.push('/guide/learned')}
                hitSlop={8}
                style={[s.newChat, !learned && { paddingRight: 8 }]}
              >
                <Ionicons name="school-outline" size={16} color={colors.primaryText} />
                {learned ? <Text style={s.newChatText}> {learned}</Text> : null}
              </Pressable>
              {chat.messages.length ? (
                <Pressable
                  testID="guide-new"
                  accessibilityRole="button"
                  accessibilityLabel="New chat"
                  onPress={() => guideChat.clear()}
                  hitSlop={8}
                  style={s.newChat}
                >
                  <Ionicons name="add" size={18} color={colors.primaryText} />
                  <Text style={s.newChatText}>New</Text>
                </Pressable>
              ) : null}
            </View>
          }
        />
        <View style={s.segment} accessibilityRole="tablist">
          {AUDIENCES.map((a) => {
            const on = chat.audience === a.value;
            return (
              <Pressable
                key={a.value}
                testID={`guide-aud-${a.value}`}
                accessibilityRole="tab"
                accessibilityState={{ selected: on }}
                onPress={() => guideChat.setAudience(a.value)}
                style={[s.segItem, on && s.segOn]}
              >
                <Ionicons
                  name={on ? a.icon : (`${a.icon}-outline` as 'people-outline')}
                  size={16}
                  color={on ? colors.primaryText : colors.textMuted}
                />
                <Text style={[s.segText, on && { color: colors.primaryText, fontWeight: '800' }]}>
                  {a.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      <ScrollView
        ref={scrollRef}
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingHorizontal: space.xl, paddingVertical: space.md }}
        onContentSizeChange={keepQuestionInView}
        keyboardShouldPersistTaps="handled"
      >
        {chat.messages.length === 0 ? (
          <Welcome
            name={name}
            audience={chat.audience}
            ai={ai}
            web={web}
            onAsk={send}
            briefs={briefs}
            learned={learned}
            newInsights={newInsights}
            toCheck={toCheck}
            studying={chat.studying}
          />
        ) : (
          chat.messages.map((m) =>
            m.role === 'user' ? (
              <View
                key={m.id}
                style={s.userBubble}
                onLayout={(e) => {
                  questionY.current[m.id] = e.nativeEvent.layout.y;
                  if (follow.current?.id === m.id) keepQuestionInView();
                }}
              >
                <Text style={s.userText}>{m.text}</Text>
              </View>
            ) : (
              <Answer
                key={m.id}
                message={m}
                ctx={ctx}
                busy={chat.busy}
                onAsk={send}
                onShare={() => setShareFor(m)}
              />
            ),
          )
        )}
      </ScrollView>

      <OptionSheet
        visible={!!shareFor}
        title="Send to an agency"
        options={conversations.map((c) => {
          const about = creatorById(state, c.creatorId);
          return {
            value: c.id,
            label: `${c.contact.name} · ${agencyForConversation(state, c)?.name ?? ''}`,
            description: `${c.channel === 'email' ? 'Email' : 'WhatsApp'}${about ? ` · about ${firstName(about.name)}` : ''}`,
          };
        })}
        onSelect={(id) => {
          const conv = conversations.find((c) => c.id === id);
          if (!conv || !shareFor) return;
          const body = shareText(shareFor.text);
          const intro =
            shareFor.mode === 'data'
              ? 'Here’s the brief for the creators:'
              : 'A few tips to pass on to the creators:';
          const prefill =
            conv.channel === 'email'
              ? `Hi ${firstName(conv.contact.name)},\n\n${body}\n\nWarm regards,\n${state.workspace.name} PR`
              : `Hi ${firstName(conv.contact.name)}! ${intro}\n\n${body}`;
          setShareFor(null);
          router.push({ pathname: '/conversation/[id]', params: { id, prefill } });
        }}
        onClose={() => setShareFor(null)}
      />
    </Screen>
  );
}

function Welcome({
  name,
  audience,
  ai,
  web,
  onAsk,
  briefs,
  learned,
  newInsights,
  toCheck,
  studying,
}: {
  name: string;
  audience: GuideAudience;
  ai: boolean | null;
  web: boolean | null;
  onAsk: (q: string) => void;
  briefs: string[];
  learned: number;
  newInsights: number;
  toCheck: number;
  studying?: string;
}) {
  const notes = ARTICLES.filter((a) => a.audience === 'both' || a.audience === audience);
  return (
    <View testID="guide-welcome">
      <LinearGradient colors={GRADIENT} start={{ x: 0, y: 1 }} end={{ x: 1, y: 0 }} style={s.hero}>
        <View style={s.heroOrb}>
          <Ionicons name="sparkles" size={22} color={colors.primary} />
        </View>
        <Text style={s.heroTitle}>Hi{name ? ` ${name}` : ''}, I’m Collavue Guide</Text>
        <Text style={s.heroBody}>
          {audience === 'creator'
            ? 'Tips for the creators you book, to send through their agency: reels that work, labelling, rates and a posting checklist. Send any answer straight to the agency’s chat.'
            : 'Ask me anything: agencies, creators, pricing, captions, India’s ad rules, trends or Collavue itself. I brief you from your own data, look things up on the web and learn from your team.'}
        </Text>
        <View style={s.heroMeta} testID="guide-sources-line">
          <Ionicons
            name={ai ? 'flash' : web ? 'globe-outline' : 'book'}
            size={13}
            color={colors.white}
          />
          <Text style={s.heroMetaText}>
            {ai
              ? web
                ? 'AI answers from your data, the guide notes and the live web'
                : 'AI answers from your data, the guide notes and what Claude knows'
              : web
                ? `Answers from ${ARTICLES.length} guide notes and the web`
                : `Answers from ${ARTICLES.length} guide notes`}
          </Text>
        </View>
      </LinearGradient>

      {studying !== undefined || toCheck ? (
        <Pressable
          testID="guide-studied"
          accessibilityRole="button"
          onPress={() => router.push('/guide/learned')}
          style={({ pressed }) => [s.studied, pressed && { opacity: 0.8 }]}
        >
          {studying !== undefined ? (
            <ActivityIndicator size="small" color={colors.primary} />
          ) : (
            <Ionicons name="school" size={18} color={colors.primary} />
          )}
          <Text style={[type.small, { flex: 1, color: colors.text }]} numberOfLines={2}>
            {studying !== undefined
              ? `Studying “${studying}” by myself…`
              : `I studied ${toCheck} question${toCheck > 1 ? 's' : ''} I couldn’t answer. Check my answers.`}
          </Text>
          <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
        </Pressable>
      ) : null}

      {audience === 'brand' ? (
        <>
          <Text style={s.label}>Quick briefs</Text>
          <View style={[s.chips, { marginBottom: space.md }]}>
            {briefs.map((b, i) => (
              <Pressable
                key={b}
                testID={`guide-brief-${i}`}
                accessibilityRole="button"
                onPress={() => onAsk(b)}
                style={({ pressed }) => [s.briefChip, pressed && { opacity: 0.75 }]}
              >
                <Ionicons
                  name={
                    (
                      [
                        'sunny-outline',
                        'stats-chart-outline',
                        'create-outline',
                        'bulb-outline',
                      ] as const
                    )[i] ?? 'create-outline'
                  }
                  size={14}
                  color={colors.primaryText}
                />
                <Text style={s.chipText}>{b}</Text>
                {i === 3 && newInsights ? (
                  <View style={s.newDot} testID="guide-insights-new">
                    <Text style={s.newDotText}>{newInsights} new</Text>
                  </View>
                ) : null}
              </Pressable>
            ))}
          </View>
        </>
      ) : null}

      <Text style={s.label}>Try asking</Text>
      {STARTERS[audience].map((q, i) => (
        <Pressable
          key={q}
          testID={`guide-starter-${i}`}
          accessibilityRole="button"
          onPress={() => onAsk(q)}
          style={({ pressed }) => [s.starter, pressed && { backgroundColor: colors.surfaceAlt }]}
        >
          <Ionicons name="chatbubble-ellipses-outline" size={18} color={colors.accent} />
          <Text style={[type.body, { flex: 1, fontWeight: '600' }]}>{q}</Text>
          <Ionicons name="arrow-forward" size={16} color={colors.textMuted} />
        </Pressable>
      ))}

      <Text style={[s.label, { marginTop: space.lg }]}>Browse guide notes</Text>
      {TOPICS.map((topic) => {
        const items = notes.filter((a) => a.topic === topic);
        if (!items.length) return null;
        return (
          <View key={topic} style={s.topic}>
            <Text style={s.topicTitle}>{topic}</Text>
            {items.map((a) => (
              <Pressable
                key={a.id}
                testID={`guide-note-${a.id}`}
                accessibilityRole="button"
                onPress={() => guideChat.showArticle(a.id)}
                style={({ pressed }) => [s.noteRow, pressed && { opacity: 0.7 }]}
              >
                <Text style={[type.body, { flex: 1 }]}>{a.title}</Text>
                <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
              </Pressable>
            ))}
          </View>
        );
      })}
      <Pressable
        testID="guide-teach-hint"
        accessibilityRole="button"
        onPress={() => router.push('/guide/learned')}
        style={({ pressed }) => [s.learnCard, pressed && { opacity: 0.8 }]}
      >
        <Ionicons name="school-outline" size={20} color={colors.accent} />
        <View style={{ flex: 1 }}>
          <Text style={[type.body, { fontWeight: '800' }]}>
            {learned
              ? `Guide has learned ${learned} things in your workspace`
              : 'Teach Guide about your brand'}
          </Text>
          <Text style={type.small}>
            Tell it things like “We never pay more than ₹10,000 a reel”. Tap 👍 on good answers, 👎
            to correct one. It also learns how you write replies, studies what it couldn’t answer
            and works out patterns in your data by itself.
          </Text>
        </View>
        <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
      </Pressable>
      <Text style={[type.tiny, { marginTop: space.md, textAlign: 'center' }]}>
        {ARTICLES.length} guide notes · updated {fmtDate(Date.parse(KNOWLEDGE_UPDATED))} · kept in
        Google Drive
      </Text>
    </View>
  );
}

const MODE: Record<
  NonNullable<GuideMessage['mode']>,
  { label: string; icon: React.ComponentProps<typeof Ionicons>['name']; strong: boolean }
> = {
  ai: { label: 'AI answer', icon: 'flash', strong: true },
  notes: { label: 'Guide note', icon: 'book-outline', strong: false },
  data: { label: 'From your data', icon: 'stats-chart', strong: true },
  learned: { label: 'Learned', icon: 'school', strong: true },
  memory: { label: 'Remembered', icon: 'bookmark', strong: true },
  web: { label: 'From the web', icon: 'globe-outline', strong: true },
};

/** Opens a source page in the browser. Only https links, which is all the Guide keeps. */
function openLink(url: string) {
  if (url.startsWith('https://')) void Linking.openURL(url).catch(() => {});
}

function Answer({
  message: m,
  ctx,
  busy,
  onAsk,
  onShare,
}: {
  message: GuideMessage;
  ctx: GuideContext;
  busy: boolean;
  onAsk: (q: string) => void;
  onShare: () => void;
}) {
  const [draft, setDraft] = useState('');
  const sources = (m.sources ?? []).map(articleById).filter((a) => !!a);
  const done = m.status === 'done';
  const mode = m.mode ? MODE[m.mode] : undefined;
  const rateable =
    done &&
    !!m.question &&
    (m.mode === 'ai' || m.mode === 'notes' || m.mode === 'learned' || m.mode === 'web');
  const links = m.links ?? [];
  const modeLabel = m.mode === 'ai' && links.length ? 'AI + web' : mode?.label;
  return (
    <View style={s.answer} testID="guide-answer">
      <View style={s.answerHead}>
        <GuideOrb size={22} />
        <Text style={[type.label, { flex: 1 }]}>Collavue Guide</Text>
        {mode ? (
          <View style={[s.mode, mode.strong ? s.modeAi : s.modeNotes]}>
            <Ionicons
              name={mode.icon}
              size={11}
              color={mode.strong ? colors.primaryText : colors.textMuted}
            />
            <Text
              testID="guide-mode"
              style={[s.modeText, { color: mode.strong ? colors.primaryText : colors.textMuted }]}
            >
              {modeLabel}
            </Text>
          </View>
        ) : null}
      </View>

      {m.status === 'thinking' ? (
        <View style={s.thinking} testID="guide-thinking">
          <ActivityIndicator size="small" color={colors.primary} />
          <Text style={[type.small, { flex: 1 }]} numberOfLines={2}>
            {m.activity ?? 'Thinking…'}
          </Text>
        </View>
      ) : (
        <>
          <RichText text={m.text} />
          {m.status === 'streaming' && m.activity ? (
            <View style={s.thinking} testID="guide-activity">
              <ActivityIndicator size="small" color={colors.primary} />
              <Text style={[type.small, { flex: 1 }]} numberOfLines={2}>
                {m.activity}
              </Text>
            </View>
          ) : null}
        </>
      )}

      {m.fits?.length && m.status !== 'thinking' ? (
        <View testID="guide-fits">
          {m.fits.map((f, i) => (
            <FitCard key={f.handle} fit={f} testID={`guide-fit-${i}`} />
          ))}
        </View>
      ) : null}

      {m.note || m.memoryIds?.length ? (
        <View style={s.noteRow2}>
          {m.note ? (
            <Text style={[s.note, { flex: 1 }]}>{m.note}</Text>
          ) : (
            <View style={{ flex: 1 }} />
          )}
          {m.memoryIds?.length ? (
            <Pressable
              testID="guide-undo"
              accessibilityRole="button"
              onPress={() => guideChat.undoMemory(m.id, ctx)}
              hitSlop={8}
            >
              <Text style={s.undo}>Undo</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {done && m.choices?.length ? (
        <View style={[s.chips, { marginTop: 10 }]}>
          {m.choices.map((c, i) => (
            <Pressable
              key={c.label}
              testID={`guide-choice-${i}`}
              accessibilityRole="button"
              disabled={busy}
              onPress={() => onAsk(c.question)}
              style={({ pressed }) => [s.choice, pressed && { opacity: 0.75 }]}
            >
              <Text style={s.choiceText}>{c.label}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      {done && sources.length ? (
        <View style={{ marginTop: 10 }}>
          <Text style={s.fromLabel}>{m.mode === 'ai' ? 'Based on' : 'More in the guide'}</Text>
          <View style={s.chips}>
            {sources.map((a) => (
              <Pressable
                key={a.id}
                testID={`guide-source-${a.id}`}
                accessibilityRole="button"
                onPress={() => guideChat.showArticle(a.id, m)}
                style={({ pressed }) => [s.chip, pressed && { opacity: 0.7 }]}
              >
                <Ionicons name="document-text-outline" size={13} color={colors.primaryText} />
                <Text style={s.chipText} numberOfLines={1}>
                  {a.title}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}

      {done && links.length ? (
        <View style={{ marginTop: 10 }} testID="guide-links">
          <Text style={s.fromLabel}>From the web</Text>
          <View style={s.chips}>
            {links.map((l, i) => (
              <Pressable
                key={l.url}
                testID={`guide-link-${i}`}
                accessibilityRole="link"
                accessibilityLabel={`${l.title}, ${siteOf(l.url)}`}
                onPress={() => openLink(l.url)}
                style={({ pressed }) => [s.chip, s.linkChip, pressed && { opacity: 0.7 }]}
              >
                <Ionicons name="globe-outline" size={13} color={colors.accentText} />
                <Text style={[s.chipText, { color: colors.accentText }]} numberOfLines={1}>
                  {l.title}
                </Text>
                <Text style={s.linkSite} numberOfLines={1}>
                  {siteOf(l.url)}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}

      {done && (m.actions?.length || m.shareable) ? (
        <View style={s.actions}>
          {m.actions?.map((a) => (
            <Pressable
              key={a.href + a.label}
              testID="guide-action"
              accessibilityRole="button"
              onPress={() => router.push(a.href as Href)}
              style={({ pressed }) => [s.action, pressed && { opacity: 0.75 }]}
            >
              <Text style={s.actionText}>{a.label}</Text>
              <Ionicons name="arrow-forward" size={14} color={colors.primary} />
            </Pressable>
          ))}
          {m.shareable ? (
            <Pressable
              testID="guide-share"
              accessibilityRole="button"
              onPress={onShare}
              style={({ pressed }) => [s.action, s.shareAction, pressed && { opacity: 0.75 }]}
            >
              <Ionicons name="paper-plane" size={14} color={colors.white} />
              <Text style={[s.actionText, { color: colors.white }]}>Send to an agency</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {rateable ? (
        <View style={s.feedback}>
          <Pressable
            testID="guide-like"
            accessibilityRole="button"
            accessibilityLabel="Good answer"
            accessibilityState={{ selected: m.feedback === 'up' }}
            onPress={() => guideChat.rate(m.id, 'up', ctx)}
            hitSlop={6}
            style={[s.thumb, m.feedback === 'up' && s.thumbOn]}
          >
            <Ionicons
              name={m.feedback === 'up' ? 'thumbs-up' : 'thumbs-up-outline'}
              size={16}
              color={m.feedback === 'up' ? colors.primaryText : colors.textMuted}
            />
          </Pressable>
          <Pressable
            testID="guide-dislike"
            accessibilityRole="button"
            accessibilityLabel="Not right, teach a better answer"
            accessibilityState={{ selected: m.feedback === 'down' }}
            onPress={() => guideChat.rate(m.id, 'down', ctx)}
            hitSlop={6}
            style={[s.thumb, m.feedback === 'down' && s.thumbOn]}
          >
            <Ionicons
              name={m.feedback === 'down' ? 'thumbs-down' : 'thumbs-down-outline'}
              size={16}
              color={m.feedback === 'down' ? colors.primaryText : colors.textMuted}
            />
          </Pressable>
          {!m.teaching ? (
            <Pressable
              testID="guide-teach"
              accessibilityRole="button"
              onPress={() => {
                setDraft(m.mode === 'ai' || m.mode === 'learned' ? m.text : '');
                guideChat.rate(m.id, 'down', ctx);
              }}
              hitSlop={6}
              style={s.teachLink}
            >
              <Ionicons name="create-outline" size={14} color={colors.textMuted} />
              <Text style={s.teachLinkText}>Teach a better answer</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {m.teaching ? (
        <View style={s.teachBox}>
          <Text style={[type.small, { color: colors.text, fontWeight: '700' }]}>
            How should Guide answer “{m.question}”?
          </Text>
          <TextInput
            testID="guide-teach-input"
            value={draft}
            onChangeText={setDraft}
            placeholder="Write the answer your team wants. Guide will use it next time."
            placeholderTextColor={colors.textMuted}
            multiline
            style={s.teachInput}
          />
          <View style={{ flexDirection: 'row', gap: 8, justifyContent: 'flex-end' }}>
            <Pressable
              testID="guide-teach-cancel"
              accessibilityRole="button"
              onPress={() => guideChat.closeTeaching(m.id)}
              style={[s.action, { borderColor: colors.borderStrong }]}
            >
              <Text style={[s.actionText, { color: colors.textMuted }]}>Cancel</Text>
            </Pressable>
            <Pressable
              testID="guide-teach-save"
              accessibilityRole="button"
              disabled={!draft.trim()}
              onPress={() => guideChat.teach(m.id, draft, ctx)}
              style={[s.action, s.saveAction, !draft.trim() && { opacity: 0.45 }]}
            >
              <Ionicons name="school" size={14} color={colors.white} />
              <Text style={[s.actionText, { color: colors.white }]}>Teach Guide</Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      {done && m.followups?.length ? (
        <View style={{ marginTop: 12 }}>
          <Text style={s.fromLabel}>Ask next</Text>
          {m.followups.map((f, i) => (
            <Pressable
              key={f}
              testID={`guide-followup-${i}`}
              accessibilityRole="button"
              disabled={busy}
              onPress={() => onAsk(f)}
              style={({ pressed }) => [s.followup, pressed && { opacity: 0.7 }]}
            >
              <Ionicons name="return-down-forward" size={14} color={colors.accent} />
              <Text style={s.followupText}>{f}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  headerWrap: {
    paddingHorizontal: space.xl,
    paddingBottom: space.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.borderStrong,
    backgroundColor: colors.bg,
  },
  newChat: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    backgroundColor: colors.primarySoft,
    borderRadius: radius.pill,
    paddingLeft: 8,
    paddingRight: 12,
    paddingVertical: 6,
  },
  newChatText: { color: colors.primaryText, fontWeight: '800', fontSize: 14 },
  segment: {
    flexDirection: 'row',
    backgroundColor: colors.surfaceAlt,
    borderRadius: radius.pill,
    padding: 3,
    marginTop: 2,
  },
  segItem: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: radius.pill,
    paddingVertical: 7,
  },
  segOn: {
    backgroundColor: colors.surface,
    shadowColor: colors.text,
    shadowOpacity: 0.1,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  segText: { fontSize: 14, fontWeight: '600', color: colors.textMuted },
  hero: { borderRadius: radius.lg, padding: space.lg, marginBottom: space.lg },
  heroOrb: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  heroTitle: { color: colors.white, fontSize: 21, fontWeight: '900', letterSpacing: -0.3 },
  heroBody: { color: 'rgba(255,255,255,0.92)', fontSize: 15, lineHeight: 21, marginTop: 4 },
  heroMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(255,255,255,0.2)',
    borderRadius: radius.pill,
    paddingHorizontal: 9,
    paddingVertical: 4,
    marginTop: 12,
  },
  heroMetaText: { color: colors.white, fontSize: 12.5, fontWeight: '700' },
  label: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginBottom: 8,
  },
  starter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 8,
  },
  topic: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 4,
    marginBottom: 10,
  },
  topicTitle: { fontSize: 13, fontWeight: '800', color: colors.accentText, marginBottom: 2 },
  noteRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 9,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  userBubble: {
    alignSelf: 'flex-end',
    maxWidth: '85%',
    backgroundColor: colors.primary,
    borderRadius: 18,
    borderBottomRightRadius: 6,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginBottom: 10,
  },
  userText: { color: colors.white, fontSize: 15.5, lineHeight: 21 },
  answer: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 18,
    borderBottomLeftRadius: 6,
    padding: 14,
    marginBottom: 14,
  },
  answerHead: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  mode: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: radius.pill,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  modeAi: { backgroundColor: colors.primarySoft },
  modeNotes: { backgroundColor: colors.surfaceAlt },
  modeText: { fontSize: 11.5, fontWeight: '800' },
  thinking: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 4 },
  note: { fontSize: 13, color: colors.textMuted, fontStyle: 'italic', marginTop: 8 },
  fromLabel: { fontSize: 12, fontWeight: '800', color: colors.textMuted, marginBottom: 6 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    maxWidth: '100%',
    backgroundColor: colors.primarySoft,
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  chipText: { color: colors.primaryText, fontSize: 13, fontWeight: '700', flexShrink: 1 },
  linkChip: { backgroundColor: colors.accentSoft, maxWidth: '100%' },
  linkSite: { fontSize: 11.5, color: colors.textMuted, flexShrink: 0 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  action: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1.5,
    borderColor: colors.primary,
    borderRadius: radius.pill,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  shareAction: { backgroundColor: colors.accent, borderColor: colors.accent },
  actionText: { color: colors.primary, fontWeight: '800', fontSize: 14 },
  studied: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    marginBottom: space.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  newDot: {
    backgroundColor: colors.primary,
    borderRadius: 999,
    paddingHorizontal: 6,
    paddingVertical: 1,
    marginLeft: 2,
  },
  newDotText: { color: colors.white, fontSize: 11, fontWeight: '800' },
  briefChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.primarySoft,
    borderRadius: radius.pill,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  learnCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.accentSoft,
    borderRadius: radius.md,
    padding: 14,
    marginTop: space.sm,
  },
  noteRow2: { flexDirection: 'row', alignItems: 'flex-end', gap: 10 },
  undo: { color: colors.primary, fontWeight: '800', fontSize: 14, marginTop: 8 },
  choice: {
    backgroundColor: colors.primary,
    borderRadius: radius.pill,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  choiceText: { color: colors.white, fontWeight: '800', fontSize: 14 },
  feedback: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  thumb: {
    width: 34,
    height: 30,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceAlt,
  },
  thumbOn: { backgroundColor: colors.primarySoft },
  teachLink: { flexDirection: 'row', alignItems: 'center', gap: 4, marginLeft: 'auto' },
  teachLinkText: { color: colors.textMuted, fontSize: 13, fontWeight: '700' },
  teachBox: {
    marginTop: 10,
    backgroundColor: colors.surfaceAlt,
    borderRadius: radius.md,
    padding: 12,
    gap: 8,
  },
  teachInput: {
    minHeight: 80,
    maxHeight: 180,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    padding: 10,
    fontSize: 15,
    color: colors.text,
    textAlignVertical: 'top',
  },
  saveAction: { backgroundColor: colors.primary, borderColor: colors.primary },
  followup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 7,
  },
  followupText: { color: colors.accentText, fontSize: 14.5, fontWeight: '700', flex: 1 },
  composer: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  input: {
    flex: 1,
    minHeight: 44,
    maxHeight: 110,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: 22,
    paddingHorizontal: 16,
    paddingTop: 11,
    paddingBottom: 10,
    fontSize: 16,
    color: colors.text,
    backgroundColor: colors.surface,
  },
  send: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  stop: { backgroundColor: colors.text },
  stopSquare: { width: 14, height: 14, borderRadius: 3, backgroundColor: colors.white },
  disclaimer: { fontSize: 11.5, color: colors.textMuted, textAlign: 'center', marginTop: 6 },
});
