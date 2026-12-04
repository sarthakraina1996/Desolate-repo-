// Add a creator, optionally straight from an unmatched WhatsApp number or email address.
import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';

import { BackRow, Screen } from '../../../components/chrome';
import { Button, Chip, Field, Notice, SelectField, Title } from '../../../components/ui';
import { normaliseEmail, normalisePhone } from '../../../lib/format';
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
    fromConversation?: string;
    name?: string;
    phone?: string;
    email?: string;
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
  const [phone, setPhone] = useState(params.phone ?? '');
  const [email, setEmail] = useState(params.email ?? '');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');

  function togglePlatform(p: Platform) {
    setPlatforms((cur) => (cur.includes(p) ? cur.filter((x) => x !== p) : [...cur, p]));
  }

  function save() {
    if (!name.trim()) return setError('Add the creator’s name.');
    if (!phone.trim() && !email.trim())
      return setError('Add a WhatsApp number or email so their messages can be matched.');
    const clash = state.creators.find(
      (c) =>
        (phone.trim() && normalisePhone(c.phone) === normalisePhone(phone)) ||
        (email.trim() && normaliseEmail(c.email) === normaliseEmail(email)),
    );
    if (clash) return setError(`${clash.name} already uses this number or email.`);
    const id = actions.addCreator({
      name: name.trim(),
      handle: handle.trim()
        ? handle.trim().startsWith('@')
          ? handle.trim()
          : `@${handle.trim()}`
        : '',
      city: city.trim() || '—',
      niche,
      platforms: platforms.length ? platforms : ['Instagram'],
      phone: phone.trim() || undefined,
      email: email.trim() || undefined,
      notes: notes.trim(),
      followers: Number(params.followers) || undefined,
    });
    if (params.fromConversation) {
      actions.linkConversation(params.fromConversation, id);
      showToast({
        icon: 'check',
        title: `${name.trim()} added`,
        body: 'The conversation is now linked to the new profile.',
      });
      router.back();
    } else {
      showToast({ icon: 'check', title: `${name.trim()} added to Creators` });
      router.replace(`/creator/${id}` as Href);
    }
  }

  return (
    <Screen
      tab="creators"
      footer={<Button testID="save-creator" label="Save creator" onPress={save} />}
    >
      <BackRow
        label={params.fromConversation ? 'Inbox' : 'Creators'}
        icon={
          <Ionicons
            name={params.fromConversation ? 'mail-outline' : 'people-outline'}
            size={18}
            color={colors.text}
          />
        }
      />
      <Title>Add creator</Title>
      {params.handle && !params.fromConversation ? (
        <Notice
          icon="sparkles"
          title={`From your research on ${params.handle}`}
          body="Name, handle, city and followers are filled in. Add a WhatsApp number or email so their messages match."
        />
      ) : null}
      {params.fromConversation ? (
        <Notice
          icon="link-outline"
          title="From an unmatched conversation"
          body="Saving links the conversation to this creator. Future messages from the same number or email match automatically."
        />
      ) : null}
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
        testID="creator-phone"
        label="WhatsApp number"
        value={phone}
        onChangeText={setPhone}
        placeholder="+91 98xxx xxxxx"
        keyboardType="phone-pad"
      />
      <Field
        testID="creator-email"
        label="Email"
        value={email}
        onChangeText={setEmail}
        placeholder="name@example.com"
        keyboardType="email-address"
        autoCapitalize="none"
      />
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
