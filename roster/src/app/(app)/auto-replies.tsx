// Auto-replies: Collavue Guide answers routine agency messages in the team's style, and leaves
// anything about money, dates or problems for a person.
import Ionicons from '@expo/vector-icons/Ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';

import { BackRow, Screen } from '../../components/chrome';
import { Card, onThumb } from '../../components/ui';
import { firstName, fmtDay, fmtTime } from '../../lib/format';
import { ALWAYS_HELD, AUTO_RULES, autoRepliesOf, autoReplyText } from '../../store/assistant';
import { campaignById, conversationById } from '../../store/selectors';
import { useStore } from '../../store/store';
import type { AutoReplies } from '../../store/types';
import { colors, GRADIENT, radius, space, type } from '../../theme';

const MODES: { value: AutoReplies['mode']; label: string; body: string }[] = [
  {
    value: 'send',
    label: 'Send automatically',
    body: 'The reply goes out on WhatsApp or email straight away, marked as an auto-reply.',
  },
  {
    value: 'draft',
    label: 'Draft for me to check',
    body: 'The reply waits in the chat’s message box. You check it and press Send.',
  },
];

export default function AutoRepliesScreen() {
  const { state, actions } = useStore();
  const auto = autoRepliesOf(state);
  // Examples use a real collab so names, dates and hashtags look like the real thing.
  const sample = state.collabs.find((c) => c.stage !== 'published') ?? state.collabs[0];
  const sampleCreator = state.creators.find((c) => c.id === sample?.creatorId);
  const example = (rule: (typeof AUTO_RULES)[number]['id']) =>
    autoReplyText(state, rule, {
      name:
        rule === 'enquiry'
          ? 'Neha'
          : firstName(
              state.agencies?.find((a) => a.id === sampleCreator?.agencyId)?.contact.name ?? 'Ira',
            ),
      about: rule === 'enquiry' ? undefined : firstName(sampleCreator?.name ?? 'Aanya'),
      channel: 'whatsapp',
      collab: rule === 'enquiry' ? undefined : sample,
      campaign: rule === 'enquiry' ? undefined : campaignById(state, sample?.campaignId),
    });

  return (
    <Screen header={false}>
      <BackRow label="Auto-replies" />

      <LinearGradient colors={GRADIENT} start={{ x: 0, y: 1 }} end={{ x: 1, y: 0 }} style={s.hero}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ flex: 1 }}>
            <Text style={s.heroTitle}>Collavue Guide replies for you</Text>
            <Text style={s.heroBody}>
              Routine messages get an instant reply in your style. Anything about money, dates or a
              problem waits for you.
            </Text>
          </View>
          <Switch
            testID="auto-on"
            value={auto.on}
            onValueChange={(on) => actions.setAutoReplies({ on })}
            trackColor={{ false: 'rgba(255,255,255,0.35)', true: colors.white }}
            thumbColor={auto.on ? colors.primary : colors.white}
            {...onThumb(colors.primary)}
            accessibilityLabel="Auto-replies"
          />
        </View>
        <Text style={s.heroState} testID="auto-state">
          {auto.on
            ? auto.mode === 'send'
              ? 'On · sending automatically'
              : 'On · drafting for you'
            : 'Off'}
        </Text>
      </LinearGradient>

      <Text style={s.label}>When a rule matches</Text>
      <Card style={{ marginBottom: space.lg, paddingVertical: 6 }}>
        {MODES.map((m, i) => {
          const on = auto.mode === m.value;
          return (
            <Pressable
              key={m.value}
              testID={`auto-mode-${m.value}`}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
              onPress={() => actions.setAutoReplies({ mode: m.value })}
              style={[s.mode, i > 0 && s.border]}
            >
              <Ionicons
                name={on ? 'radio-button-on' : 'radio-button-off'}
                size={22}
                color={on ? colors.primary : colors.textMuted}
              />
              <View style={{ flex: 1 }}>
                <Text style={[type.body, { fontWeight: '700' }]}>{m.label}</Text>
                <Text style={type.small}>{m.body}</Text>
              </View>
            </Pressable>
          );
        })}
      </Card>

      <Text style={s.label}>Routine messages</Text>
      {AUTO_RULES.map((r) => (
        <Card key={r.id} style={{ marginBottom: space.sm }} testID={`auto-card-${r.id}`}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <View style={{ flex: 1 }}>
              <Text style={[type.body, { fontWeight: '800' }]}>{r.title}</Text>
              <Text style={type.small}>{r.when}</Text>
            </View>
            <Switch
              testID={`auto-rule-${r.id}`}
              value={auto.rules[r.id]}
              onValueChange={(v) => actions.setAutoReplies({ rules: { ...auto.rules, [r.id]: v } })}
              trackColor={{ false: colors.borderStrong, true: colors.primary }}
              thumbColor={colors.white}
              {...onThumb(colors.white)}
              accessibilityLabel={r.title}
            />
          </View>
          <View style={[s.bubble, !auto.rules[r.id] && { opacity: 0.45 }]}>
            <Text style={s.bubbleText}>{example(r.id)}</Text>
          </View>
        </Card>
      ))}

      <Card
        style={{
          marginTop: space.sm,
          marginBottom: space.lg,
          backgroundColor: colors.proSoft,
          borderColor: colors.proBorder,
        }}
      >
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', marginBottom: 6 }}>
          <Ionicons name="shield-checkmark-outline" size={20} color={colors.proText} />
          <Text style={[type.body, { fontWeight: '800' }]}>Always left for you</Text>
        </View>
        {ALWAYS_HELD.map((x) => (
          <Text key={x} style={[type.small, { color: colors.text, marginTop: 2 }]}>
            • {x}
          </Text>
        ))}
        <Text style={[type.tiny, { marginTop: 8 }]}>
          Guide adds a line in the chat saying why it didn’t reply, so nothing slips.
        </Text>
      </Card>

      <Pressable
        testID="auto-style"
        accessibilityRole="button"
        onPress={() => router.push('/guide/learned')}
        style={({ pressed }) => [s.styleLink, pressed && { opacity: 0.8 }]}
      >
        <Ionicons name="color-wand-outline" size={18} color={colors.accent} />
        <Text style={[type.body, { flex: 1, fontWeight: '700' }]}>
          Replies follow how your team writes
        </Text>
        <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
      </Pressable>

      <Text style={[s.label, { marginTop: space.lg }]}>Recent activity</Text>
      <Card style={{ marginBottom: space.xl }}>
        {auto.log.length ? (
          auto.log.slice(0, 12).map((e, i) => {
            const conv = conversationById(state, e.conversationId);
            const rule = AUTO_RULES.find((r) => r.id === e.rule);
            const icon =
              e.outcome === 'sent'
                ? 'paper-plane-outline'
                : e.outcome === 'drafted'
                  ? 'create-outline'
                  : 'hand-left-outline';
            const what =
              e.outcome === 'sent'
                ? `Replied: ${rule?.title ?? 'routine message'}`
                : e.outcome === 'drafted'
                  ? `Drafted: ${rule?.title ?? 'routine message'}`
                  : `Left for you: ${e.reason}`;
            return (
              <Pressable
                key={e.id}
                testID={`auto-log-${i}`}
                accessibilityRole="button"
                onPress={() => conv && router.push(`/conversation/${conv.id}`)}
                style={[s.logRow, i > 0 && s.border]}
              >
                <Ionicons
                  name={icon}
                  size={18}
                  color={e.outcome === 'held' ? colors.pro : colors.primary}
                />
                <View style={{ flex: 1 }}>
                  <Text style={[type.body, { fontWeight: '700' }]}>
                    {conv?.contact.name ?? 'Conversation'}
                  </Text>
                  <Text style={type.small}>{what}</Text>
                </View>
                <Text style={type.tiny}>
                  {fmtDay(e.at)}, {fmtTime(e.at)}
                </Text>
              </Pressable>
            );
          })
        ) : (
          <Text style={type.small}>
            {auto.on
              ? 'Nothing yet. Replies and held messages show up here.'
              : 'Turn auto-replies on, then make a message arrive from Account → Demo controls.'}
          </Text>
        )}
      </Card>
    </Screen>
  );
}

const s = StyleSheet.create({
  hero: { borderRadius: radius.lg, padding: space.lg, marginBottom: space.lg },
  heroTitle: { color: colors.white, fontSize: 20, fontWeight: '900', letterSpacing: -0.3 },
  heroBody: { color: 'rgba(255,255,255,0.92)', fontSize: 14.5, lineHeight: 20, marginTop: 4 },
  heroState: {
    alignSelf: 'flex-start',
    marginTop: 12,
    backgroundColor: 'rgba(255,255,255,0.2)',
    color: colors.white,
    fontWeight: '800',
    fontSize: 12.5,
    borderRadius: radius.pill,
    overflow: 'hidden',
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  label: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginBottom: 8,
  },
  mode: { flexDirection: 'row', gap: 10, alignItems: 'flex-start', paddingVertical: 10 },
  border: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  bubble: {
    marginTop: 10,
    alignSelf: 'flex-start',
    backgroundColor: colors.bubbleOut,
    borderRadius: 14,
    borderBottomLeftRadius: 4,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  bubbleText: { fontSize: 14.5, color: colors.text, lineHeight: 20 },
  styleLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.accentSoft,
    borderRadius: radius.md,
    padding: 14,
  },
  logRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10 },
});
