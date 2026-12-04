// Check a creator: type an Instagram handle (or paste a link) to see their numbers, the brands
// they've worked with, and whether they're right for this business.
import Ionicons from '@expo/vector-icons/Ionicons';
import { router, type Href } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import { BackRow, Screen } from '../../../components/chrome';
import { FitPill, FitScore } from '../../../components/fit';
import {
  Avatar,
  Button,
  Card,
  Chip,
  ListRow,
  Notice,
  SectionHeader,
  Title,
} from '../../../components/ui';
import { fmtShort } from '../../../lib/format';
import {
  businessLine,
  businessOf,
  findProfile,
  normHandle,
  researchCreator,
  tryHandles,
  type FitLabel,
  type FitTone,
} from '../../../store/research';
import { useNow, useStore } from '../../../store/store';
import { colors, radius, space, type } from '../../../theme';

const TONE: Record<FitLabel, FitTone> = {
  'Strong fit': 'green',
  'Good fit, with checks': 'blue',
  Maybe: 'amber',
  'Not a fit': 'red',
};

export default function CheckCreator() {
  const { state } = useStore();
  const now = useNow();
  const [q, setQ] = useState('');
  const [error, setError] = useState('');
  const business = businessOf(state);

  // The workspace's own creators, best fit first.
  const ranked = useMemo(
    () =>
      state.creators
        .map((c) => ({ c, r: c.handle ? researchCreator(state, c.handle, now) : null }))
        .filter((x) => !!x.r)
        .sort((a, b) => (b.r?.fit.score ?? 0) - (a.r?.fit.score ?? 0)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [state.creators, state.business],
  );

  function go(text = q) {
    const t = text.trim();
    if (!t) return setError('Type an @handle or paste their Instagram link.');
    const profile = findProfile(state, t);
    const handle = profile?.handle ?? normHandle(t);
    if (!handle) return setError('That doesn’t look like an Instagram handle. Try @name.');
    setError('');
    router.push(`/research/${handle.slice(1)}` as Href);
  }

  return (
    <Screen tab="creators">
      <BackRow
        label="Creators"
        icon={<Ionicons name="people-outline" size={18} color={colors.text} />}
      />
      <Title>Check a creator</Title>
      <Text style={[type.body, { color: colors.textMuted, marginBottom: space.md }]}>
        Collavue reads their public profile and recent posts, finds the brands they’ve worked with,
        checks their followers are real, and tells you if they’re right for {state.workspace.name}.
      </Text>

      <View style={s.search}>
        <Ionicons name="logo-instagram" size={22} color={colors.text} />
        <TextInput
          testID="research-input"
          value={q}
          onChangeText={(t) => {
            setQ(t);
            if (error) setError('');
          }}
          onSubmitEditing={() => go()}
          returnKeyType="search"
          autoCapitalize="none"
          autoCorrect={false}
          placeholder="@handle or instagram.com link"
          placeholderTextColor={colors.textMuted}
          style={s.input}
        />
      </View>
      {error ? (
        <Text
          style={[type.small, { color: colors.danger, marginBottom: 8 }]}
          accessibilityRole="alert"
        >
          {error}
        </Text>
      ) : null}
      <Button testID="research-go" label="Check creator" icon="sparkles" onPress={() => go()} />

      <Card
        testID="research-business"
        onPress={() => router.push('/research/business')}
        style={{ marginTop: space.lg, flexDirection: 'row', alignItems: 'center', gap: 12 }}
      >
        <Ionicons name="storefront-outline" size={24} color={colors.primary} />
        <View style={{ flex: 1 }}>
          <Text style={type.label}>What {state.workspace.name} looks for</Text>
          <Text style={type.small}>{businessLine(business)}</Text>
        </View>
        <Text style={{ color: colors.primary, fontWeight: '700' }}>Edit</Text>
      </Card>

      {state.research?.length ? (
        <>
          <SectionHeader title="Recently checked" />
          {state.research.map((e, i) => (
            <ListRow
              key={e.handle}
              testID={`research-recent-${i}`}
              title={e.name}
              subtitle={`${e.handle} · ${fmtShort(e.at)}`}
              right={
                e.label ? (
                  <FitPill label={e.label as FitLabel} tone={TONE[e.label as FitLabel] ?? 'blue'} />
                ) : null
              }
              onPress={() => router.push(`/research/${e.handle.slice(1)}` as Href)}
            />
          ))}
        </>
      ) : null}

      <SectionHeader title="Try a creator" />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 8 }}>
        {tryHandles(state).map((h, i) => (
          <View key={h} testID={`research-try-${i}`}>
            <Chip label={h} onPress={() => go(h)} />
          </View>
        ))}
      </View>

      {ranked.length ? (
        <>
          <SectionHeader title="Your creators, by fit" />
          {ranked.map(({ c, r }) => (
            <ListRow
              key={c.id}
              testID={`research-mine-${c.id}`}
              left={<Avatar name={c.name} avatar={c.avatar} size={40} />}
              title={c.name}
              subtitle={`${r!.fit.label} · ${r!.fit.reasons[0]?.split('. ')[0] ?? r!.fit.risks[0]?.split('. ')[0] ?? ''}`}
              right={<FitScore score={r!.fit.score} tone={r!.fit.tone} size={40} />}
              onPress={() => router.push(`/research/${c.handle.slice(1)}` as Href)}
            />
          ))}
        </>
      ) : null}

      <View style={{ height: space.lg }} />
      <Notice
        icon="flask-outline"
        title="Sample data in this demo"
        body="The demo has public profiles for 11 creators. The live app reads any public Instagram creator or business account, and audience insights for creators who connect Instagram."
      />
    </Screen>
  );
}

const s = StyleSheet.create({
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.md,
    paddingHorizontal: 14,
    backgroundColor: colors.surface,
    marginBottom: space.md,
    gap: 10,
  },
  input: { flex: 1, fontSize: 17, paddingVertical: 13, color: colors.text },
});
