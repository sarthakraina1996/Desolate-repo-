// Pieces of Collavue Guide used across the app: rich answer text and "Ask Guide" links.
import Ionicons from '@expo/vector-icons/Ionicons';
import { router, type Href } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, type } from '../theme';
import { GuideOrb } from './brand';

/** **bold** inside a line. */
function Inline({ text, style }: { text: string; style?: object }) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g).filter(Boolean);
  return (
    <Text style={style}>
      {parts.map((p, i) =>
        p.startsWith('**') && p.endsWith('**') ? (
          <Text key={i} style={{ fontWeight: '800' }}>
            {p.slice(2, -2)}
          </Text>
        ) : (
          p
        ),
      )}
    </Text>
  );
}

/** Paragraphs, "- " bullets and **bold**: the format guide notes and AI answers use. */
export function RichText({ text }: { text: string }) {
  const blocks: ({ kind: 'p'; text: string } | { kind: 'li'; text: string })[] = [];
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    const bullet = line.match(/^(?:[-•*]|\d+[.)])\s+(.*)$/);
    if (bullet) blocks.push({ kind: 'li', text: bullet[1] });
    else blocks.push({ kind: 'p', text: line });
  }
  return (
    <View style={{ gap: 6 }}>
      {blocks.map((b, i) =>
        b.kind === 'li' ? (
          <View key={i} style={s.li}>
            <View style={s.dot} />
            <Inline text={b.text} style={[type.body, s.text, { flex: 1 }]} />
          </View>
        ) : (
          <Inline key={i} text={b.text} style={[type.body, s.text]} />
        ),
      )}
    </View>
  );
}

/** Opens the Guide and asks a question about what is on screen. */
export function GuideLink({ question, testID }: { question: string; testID?: string }) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={`Ask Collavue Guide: ${question}`}
      onPress={() =>
        router.push({ pathname: '/guide', params: { q: question } } as unknown as Href)
      }
      style={({ pressed }) => [s.link, pressed && { opacity: 0.8 }]}
    >
      <GuideOrb size={24} />
      <Text style={s.linkText} numberOfLines={2}>
        {question}
      </Text>
      <Ionicons name="chevron-forward" size={16} color={colors.primaryText} />
    </Pressable>
  );
}

const s = StyleSheet.create({
  text: { fontSize: 15.5, lineHeight: 22 },
  li: { flexDirection: 'row', alignItems: 'flex-start', gap: 9 },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.accent,
    marginTop: 8,
  },
  link: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.primarySoft,
    borderRadius: 14,
    paddingHorizontal: 10,
    paddingVertical: 9,
    marginVertical: 8,
  },
  linkText: { flex: 1, color: colors.primaryText, fontWeight: '700', fontSize: 14.5 },
});
