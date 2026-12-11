// Agencies: the influencer and talent agencies the brand books creators through, with their rosters.
import Ionicons from '@expo/vector-icons/Ionicons';
import { router, type Href } from 'expo-router';
import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { AgencyRow } from '../../../components/agency';
import { GuideOrb } from '../../../components/brand';
import { Screen } from '../../../components/chrome';
import { Button, Card, Chip, EmptyState, OptionSheet, Title } from '../../../components/ui';
import { agenciesOf, collabsForAgency, rosterOf } from '../../../store/selectors';
import { useStore } from '../../../store/store';
import { colors, radius, space, type } from '../../../theme';

export default function AgenciesScreen() {
  const { state } = useStore();
  const [q, setQ] = useState('');
  const [speciality, setSpeciality] = useState('All');
  const [city, setCity] = useState('All');
  const [sheet, setSheet] = useState(false);
  const agencies = agenciesOf(state);

  const specialities = useMemo(
    () => ['All', ...Array.from(new Set(agencies.flatMap((a) => a.specialities)))],
    [agencies],
  );
  const cities = useMemo(
    () => ['All', ...Array.from(new Set(agencies.map((a) => a.city))).sort()],
    [agencies],
  );

  const needle = q.trim().toLowerCase();
  const list = agencies
    .map((a) => {
      const roster = rosterOf(state, a.id);
      const named = needle
        ? roster.filter((c) => `${c.name} ${c.handle}`.toLowerCase().includes(needle))
        : [];
      const text =
        `${a.name} ${a.handle ?? ''} ${a.city} ${a.specialities.join(' ')} ${a.contact.name}`.toLowerCase();
      return { a, roster, named, hit: !needle || text.includes(needle) || named.length > 0 };
    })
    .filter(
      (x) =>
        x.hit &&
        (speciality === 'All' || x.a.specialities.includes(speciality)) &&
        (city === 'All' || x.a.city === city),
    );

  return (
    <Screen
      footer={
        <Button
          testID="add-agency"
          label="Add agency"
          icon="add"
          onPress={() => router.push('/agency/new')}
        />
      }
    >
      <Title>Agencies</Title>
      <Text style={[type.small, { marginTop: -6, marginBottom: space.md }]}>
        Book creators through their agencies. Each agency brings a roster of creators.
      </Text>
      <View style={s.search}>
        <Ionicons name="search-outline" size={22} color={colors.text} />
        <TextInput
          testID="agency-search"
          value={q}
          onChangeText={setQ}
          placeholder="Search agencies or their creators"
          placeholderTextColor={colors.textMuted}
          style={s.searchInput}
        />
      </View>
      <Card testID="open-research" onPress={() => router.push('/research')} style={s.research}>
        <GuideOrb size={36} />
        <View style={{ flex: 1 }}>
          <Text style={type.h3}>Check an agency before you book</Text>
          <Text style={type.small}>
            Its creators’ real followers, audience and brands, and whether it’s right for you
          </Text>
        </View>
        <Ionicons name="chevron-forward" size={20} color={colors.primary} />
      </Card>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 10 }}>
        {specialities.map((n) => (
          <Chip
            key={n}
            label={n}
            tone="green"
            active={speciality === n}
            onPress={() => setSpeciality(n)}
          />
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
          onPress={() => setSheet(true)}
        />
        {agencies.length >= 2 ? (
          <Chip
            testID="compare-agencies"
            label="Compare agencies"
            tone="green"
            icon={<Ionicons name="git-compare-outline" size={16} color={colors.text} />}
            onPress={() => router.push('/agency/compare' as Href)}
          />
        ) : null}
      </View>

      {list.length === 0 ? (
        <EmptyState
          icon="business-outline"
          title="No agencies match"
          body="Try another name, creator, city or speciality, or add the agency."
        />
      ) : (
        list.map(({ a, roster, named }) => {
          const booked = collabsForAgency(state, a.id).length;
          return (
            <AgencyRow
              key={a.id}
              testID={`agency-${a.id}`}
              agency={a}
              creators={roster.length}
              followers={roster.reduce((t, c) => t + (c.followers ?? 0), 0)}
              extra={
                named.length
                  ? `represents ${named.map((c) => c.name).join(', ')}`
                  : booked
                    ? `${booked} ${booked === 1 ? 'booking' : 'bookings'}`
                    : 'not booked yet'
              }
            />
          );
        })
      )}

      <OptionSheet
        visible={sheet}
        title="Filter by city"
        selected={city}
        options={cities.map((c) => ({ value: c, label: c === 'All' ? 'Any city' : c }))}
        onSelect={setCity}
        onClose={() => setSheet(false)}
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
  research: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: space.md,
    backgroundColor: colors.primarySoft,
    borderColor: colors.primarySoft,
  },
});
