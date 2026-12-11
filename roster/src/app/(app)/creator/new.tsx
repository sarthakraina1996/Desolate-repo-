// Add a creator to an agency's roster, by hand or from research on their public profile.
import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';

import { BackRow, Screen } from '../../../components/chrome';
import { AgencyMark } from '../../../components/agency';
import { Button, Chip, Field, Notice, SelectField, Title } from '../../../components/ui';
import { agenciesOf, agencyById } from '../../../store/selectors';
import { useStore } from '../../../store/store';
import type { Platform } from '../../../store/types';
import { colors, space, type } from '../../../theme';

const NICHES = [
  'Food',
  'Lifestyle',
  'Café culture',
  'Travel',
  'Fashion',
  'Fitness',
  'Parenting',
  'Tech',
];
const ALL_PLATFORMS: Platform[] = ['Instagram', 'YouTube', 'Facebook', 'LinkedIn'];

export default function NewCreator() {
  const params = useLocalSearchParams<{
    /** The agency whose roster they join. */
    agency?: string;
    name?: string;
    /** From creator research. */
    handle?: string;
    city?: string;
    niche?: string;
    followers?: string;
  }>();
  const { state, actions, showToast } = useStore();
  const [name, setName] = useState(params.name ?? '');
  const [handle, setHandle] = useState(params.handle ?? '');
  const [city, setCity] = useState(params.city ?? '');
  const [niche, setNiche] = useState(params.niche ?? 'Food');
  const [platforms, setPlatforms] = useState<Platform[]>(['Instagram']);
  const [agencyId, setAgencyId] = useState<string | undefined>(
    agencyById(state, params.agency)?.id,
  );
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');

  function togglePlatform(p: Platform) {
    setPlatforms((cur) => (cur.includes(p) ? cur.filter((x) => x !== p) : [...cur, p]));
  }

  function save() {
    if (!name.trim()) return setError('Add the creator’s name.');
    if (!agencyId) return setError('Choose the agency that represents them.');
    const h = handle.trim()
      ? handle.trim().startsWith('@')
        ? handle.trim()
        : `@${handle.trim()}`
      : '';
    const clash = h && state.creators.find((c) => c.handle.toLowerCase() === h.toLowerCase());
    if (clash) return setError(`${clash.name} already uses ${h}.`);
    const id = actions.addCreator({
      name: name.trim(),
      handle: h,
      city: city.trim() || '—',
      niche,
      platforms: platforms.length ? platforms : ['Instagram'],
      agencyId,
      notes: notes.trim(),
      followers: Number(params.followers) || undefined,
    });
    const agency = agencyById(state, agencyId);
    showToast({ icon: 'check', title: `${name.trim()} added to ${agency?.name ?? 'the roster'}` });
    router.replace(`/creator/${id}` as Href);
  }

  return (
    <Screen
      tab="agencies"
      footer={<Button testID="save-creator" label="Add to roster" onPress={save} />}
    >
      <BackRow
        label={agencyById(state, params.agency)?.name ?? 'Agencies'}
        icon={<Ionicons name="business-outline" size={18} color={colors.text} />}
      />
      <Title>Add creator to a roster</Title>
      <Notice
        icon={params.handle ? 'sparkles' : 'business-outline'}
        title={
          params.handle
            ? `From your research on ${params.handle}`
            : 'You book them through their agency'
        }
        body="Messages, quotes and invoices go through the agency, so there’s no need for the creator’s own number or email."
      />
      <SelectField
        testID="creator-agency"
        label="Agency"
        value={agencyId}
        options={agenciesOf(state).map((a) => ({
          value: a.id,
          label: a.name,
          description: `${a.contact.name} · ${a.city}`,
          left: <AgencyMark agency={a} size={32} />,
        }))}
        onChange={setAgencyId}
        placeholder="Who represents them?"
      />
      <Field
        testID="creator-name"
        label="Name"
        value={name}
        onChangeText={setName}
        placeholder="Full name"
      />
      <Field
        testID="creator-handle"
        label="Handle"
        value={handle}
        onChangeText={setHandle}
        placeholder="@handle"
        autoCapitalize="none"
      />
      <Field label="City" value={city} onChangeText={setCity} placeholder="e.g. Delhi" />
      <SelectField
        label="Niche"
        value={niche}
        options={(NICHES.includes(niche) ? NICHES : [niche, ...NICHES]).map((n) => ({
          value: n,
          label: n,
        }))}
        onChange={setNiche}
      />
      <Text style={[type.label, { marginBottom: 6 }]}>Platforms</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 8, marginBottom: space.md }}>
        {ALL_PLATFORMS.map((p) => (
          <Chip
            key={p}
            label={p}
            tone="green"
            active={platforms.includes(p)}
            onPress={() => togglePlatform(p)}
          />
        ))}
      </View>
      <Field
        label="Private notes"
        value={notes}
        onChangeText={setNotes}
        placeholder="Only your team sees these"
        multiline
      />
      {error ? <Text style={[type.body, { color: colors.danger }]}>{error}</Text> : null}
    </Screen>
  );
}
