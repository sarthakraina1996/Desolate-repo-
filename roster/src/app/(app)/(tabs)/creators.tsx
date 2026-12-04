import Ionicons from '@expo/vector-icons/Ionicons';
import { router, type Href } from 'expo-router';
import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { GuideOrb } from '../../../components/brand';
import { Screen } from '../../../components/chrome';
import { Avatar, Button, Card, Chip, EmptyState, OptionSheet, Title } from '../../../components/ui';
import { compactIndian } from '../../../lib/format';
import { useStore } from '../../../store/store';
import type { Platform } from '../../../store/types';
import { colors, radius, space, type } from '../../../theme';

const PLATFORM_ICON: Record<Platform, React.ComponentProps<typeof Ionicons>['name']> = {
  Instagram: 'logo-instagram',
  YouTube: 'logo-youtube',
  Facebook: 'logo-facebook',
  LinkedIn: 'logo-linkedin',
};

export default function CreatorsScreen() {
  const { state } = useStore();
  const [q, setQ] = useState('');
  const [niche, setNiche] = useState('All');
  const [city, setCity] = useState('All');
  const [platform, setPlatform] = useState('All');
  const [sheet, setSheet] = useState<'city' | 'platform' | null>(null);

  const niches = useMemo(
    () => ['All', ...Array.from(new Set(state.creators.map((c) => c.niche)))],
    [state.creators],
  );
  const cities = useMemo(
    () => ['All', ...Array.from(new Set(state.creators.map((c) => c.city))).sort()],
    [state.creators],
  );
  const platforms = useMemo(
    () => ['All', ...Array.from(new Set(state.creators.flatMap((c) => c.platforms)))],
    [state.creators],
  );

  const list = state.creators.filter((c) => {
    const text = `${c.name} ${c.handle} ${c.city} ${c.niche}`.toLowerCase();
    return (
      (!q || text.includes(q.toLowerCase())) &&
      (niche === 'All' || c.niche === niche) &&
      (city === 'All' || c.city === city) &&
      (platform === 'All' || c.platforms.includes(platform as Platform))
    );
  });

  return (
    <Screen
      footer={
        <Button
          testID="add-creator"
          label="Add creator"
          icon="add"
          onPress={() => router.push('/creator/new')}
        />
      }
    >
      <Title>Creators</Title>
      <View style={s.search}>
        <Ionicons name="search-outline" size={22} color={colors.text} />
        <TextInput
          testID="creator-search"
          value={q}
          onChangeText={setQ}
          placeholder="Search creators"
          placeholderTextColor={colors.textMuted}
          style={s.searchInput}
        />
      </View>
      <Card testID="open-research" onPress={() => router.push('/research')} style={s.research}>
        <GuideOrb size={36} />
        <View style={{ flex: 1 }}>
          <Text style={type.h3}>Check a creator before you book</Text>
          <Text style={type.small}>
            Followers, brands they’ve worked with, and whether they’re right for you
          </Text>
        </View>
        <Ionicons name="chevron-forward" size={20} color={colors.primary} />
      </Card>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 10 }}>
        {niches.map((n) => (
          <Chip key={n} label={n} tone="green" active={niche === n} onPress={() => setNiche(n)} />
        ))}
      </ScrollView>
      <View style={{ flexDirection: 'row', marginBottom: space.md }}>
        <Chip
          label={city === 'All' ? 'Any city' : city}
          active={city !== 'All'}
          tone="green"
          icon={
            <Ionicons
              name="location-outline"
              size={16}
              color={city !== 'All' ? colors.white : colors.text}
            />
          }
          onPress={() => setSheet('city')}
        />
        <Chip
          label={platform === 'All' ? 'Any platform' : platform}
          active={platform !== 'All'}
          tone="green"
          icon={
            <Ionicons
              name="apps-outline"
              size={16}
              color={platform !== 'All' ? colors.white : colors.text}
            />
          }
          onPress={() => setSheet('platform')}
        />
      </View>

      {list.length === 0 ? (
        <>
          <EmptyState
            icon="people-outline"
            title="No creators match"
            body="Try another name, city, niche or platform."
          />
          {/^@?[a-z0-9._]{3,30}$/i.test(q.trim()) ? (
            <Button
              testID="research-typed"
              variant="secondary"
              icon="sparkles"
              label={`Check @${q.trim().replace(/^@/, '').toLowerCase()} on Instagram`}
              onPress={() =>
                router.push(`/research/${q.trim().replace(/^@/, '').toLowerCase()}` as Href)
              }
            />
          ) : null}
        </>
      ) : (
        list.map((c) => (
          <Card
            key={c.id}
            testID={`creator-${c.id}`}
            onPress={() => router.push(`/creator/${c.id}` as Href)}
            style={s.card}
          >
            <Avatar name={c.name} avatar={c.avatar} size={64} />
            <View style={{ flex: 1, marginLeft: space.lg }}>
              <Text style={[type.h3, { fontSize: 19, fontWeight: '800' }]}>{c.name}</Text>
              <Text style={[type.body, { color: colors.textMuted }]}>
                {c.niche} · {c.city}
              </Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 }}>
                {c.platforms.map((p) => (
                  <Ionicons key={p} name={PLATFORM_ICON[p]} size={16} color={colors.textMuted} />
                ))}
                {c.followers ? (
                  <Text style={type.tiny}>{compactIndian(c.followers)} followers</Text>
                ) : null}
              </View>
            </View>
            <Ionicons name="chevron-forward" size={22} color={colors.text} />
          </Card>
        ))
      )}

      <OptionSheet
        visible={sheet === 'city'}
        title="Filter by city"
        selected={city}
        options={cities.map((c) => ({ value: c, label: c === 'All' ? 'Any city' : c }))}
        onSelect={setCity}
        onClose={() => setSheet(null)}
      />
      <OptionSheet
        visible={sheet === 'platform'}
        title="Filter by platform"
        selected={platform}
        options={platforms.map((p) => ({ value: p, label: p === 'All' ? 'Any platform' : p }))}
        onSelect={setPlatform}
        onClose={() => setSheet(null)}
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
  searchInput: { flex: 1, fontSize: 17, paddingVertical: 13, color: colors.text },
  card: { flexDirection: 'row', alignItems: 'center', marginBottom: space.md, paddingVertical: 14 },
  research: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: space.md,
    backgroundColor: colors.primarySoft,
    borderColor: colors.primarySoft,
  },
});
