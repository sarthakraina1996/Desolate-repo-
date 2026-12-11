// Check an agency: every agency judged by the creators on its roster, and a way to check any one
// creator by Instagram handle (numbers, brands they've worked with, fit for this business).
import Ionicons from '@expo/vector-icons/Ionicons';
import { router, type Href } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import { AgencyMark } from '../../../components/agency';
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
import { agencyReport, type AgencyReport } from '../../../store/agencies';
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
import { agenciesOf } from '../../../store/selectors';
import { useNow, useStore } from '../../../store/store';
import { colors, radius, space, type } from '../../../theme';

const TONE: Record<FitLabel, FitTone> = {
  'Strong fit': 'green',
  'Good fit, with checks': 'blue',
  Maybe: 'amber',
  'Not a fit': 'red',
};

export default function CheckAgency() {
  const { state } = useStore();
  const now = useNow();
  const [q, setQ] = useState('');
  const [error, setError] = useState('');
  const business = businessOf(state);

  // The workspace's agencies, best fit first.
  const agencies = useMemo(
    () =>
      agenciesOf(state)
        .map((a) => agencyReport(state, a.id, now))
        .filter((r): r is AgencyReport => !!r)
        .sort((a, b) => b.score - a.score),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [state.agencies, state.creators, state.business],
  );
  // Creators on those rosters, best fit first.
  const ranked = useMemo(
    () =>
      state.creators
        .map((c) => ({ c, r: c.handle ? researchCreator(state, c.handle, now) : null }))
        .filter((x) => !!x.r)
        .sort((a, b) => (b.r?.fit.score ?? 0) - (a.r?.fit.score ?? 0))
        .slice(0, 5),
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
    <Screen tab="agencies">
      <BackRow
        label="Agencies"
        icon={<Ionicons name="business-outline" size={18} color={colors.text} />}
      />
      <Title>Check an agency</Title>
      <Text style={[type.body, { color: colors.textMuted, marginBottom: space.md }]}>
        An agency is only as good as the creators you’d book from it. Collavue reads each creator’s
        public profile, checks their followers are real, finds the brands they’ve promoted, and
        tells you if the agency is right for {state.workspace.name}.
      </Text>

      {agencies.map((r) => (
        <ListRow
          key={r.agency.id}
          testID={`research-agency-${r.agency.id}`}
          left={<AgencyMark agency={r.agency} size={40} />}
          title={r.agency.name}
          subtitle={`${r.label} · ${r.goodFits.length} of ${r.checked.length} creators fit${r.flagged.length ? ` · ${r.flagged.length} flagged` : ''}`}
          right={<FitScore score={r.score} tone={r.tone} size={40} />}
          onPress={() => router.push(`/agency/${r.agency.id}/check` as Href)}
        />
      ))}
      {agencies.length >= 2 ? (
        <Button
          testID="research-compare"
          variant="secondary"
          icon="git-compare-outline"
          label="Compare agencies"
          onPress={() => router.push('/agency/compare' as Href)}
          style={{ marginTop: space.md }}
        />
      ) : null}

      <SectionHeader title="Check one creator" />
      <Text style={[type.small, { marginBottom: space.sm }]}>
        A creator an agency pitched you, by Instagram handle.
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
      <Button
        testID="research-go"
        variant="secondary"
        label="Check creator"
        icon="sparkles"
        onPress={() => go()}
      />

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
              subtitle={`${e.handle.startsWith('agency:') ? 'Agency' : e.handle} · ${fmtShort(e.at)}`}
              right={
                e.label ? (
                  <FitPill label={e.label as FitLabel} tone={TONE[e.label as FitLabel] ?? 'blue'} />
                ) : null
              }
              onPress={() =>
                router.push(
                  (e.handle.startsWith('agency:')
                    ? `/agency/${e.handle.slice(7)}/check`
                    : `/research/${e.handle.slice(1)}`) as Href,
                )
              }
            />
          ))}
        </>
      ) : null}

      {tryHandles(state).length ? (
        <>
          <SectionHeader title="Try a creator" />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 8 }}>
            {tryHandles(state)
              .slice(0, 4)
              .map((h, i) => (
                <View key={h} testID={`research-try-${i}`}>
                  <Chip label={h} onPress={() => go(h)} />
                </View>
              ))}
          </View>
        </>
      ) : null}

      {ranked.length ? (
        <>
          <SectionHeader title="Best creators on your agencies’ rosters" />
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
        body="The demo has three sample agencies and public profiles for their 11 creators. The live app reads any public Instagram creator or business account, and audience insights for creators who connect Instagram."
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
