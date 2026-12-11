// Add an agency, optionally straight from an unmatched WhatsApp number or email address.
import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';

import { BackRow, Screen } from '../../../components/chrome';
import { Button, Chip, Field, Notice, Title } from '../../../components/ui';
import { normaliseEmail, normalisePhone } from '../../../lib/format';
import { agenciesOf } from '../../../store/selectors';
import { useStore } from '../../../store/store';
import { colors, space, type } from '../../../theme';

const SPECIALITIES = [
  'Food',
  'Café culture',
  'Café & brunch',
  'Coffee',
  'Lifestyle',
  'Travel',
  'Fashion',
  'Fitness',
  'Regional language',
];

export default function NewAgency() {
  const params = useLocalSearchParams<{
    fromConversation?: string;
    name?: string;
    phone?: string;
    email?: string;
  }>();
  const { state, actions, showToast } = useStore();
  // From a conversation, the name we have is the person who wrote, not the agency.
  const [name, setName] = useState('');
  const [city, setCity] = useState('');
  const [specialities, setSpecialities] = useState<string[]>(['Food']);
  const [contactName, setContactName] = useState(params.name ?? '');
  const [role, setRole] = useState('Talent manager');
  const [phone, setPhone] = useState(params.phone ?? '');
  const [email, setEmail] = useState(params.email ?? '');
  const [fee, setFee] = useState('15');
  const [terms, setTerms] = useState('');
  const [error, setError] = useState('');

  function toggle(x: string) {
    setSpecialities((cur) => (cur.includes(x) ? cur.filter((y) => y !== x) : [...cur, x]));
  }

  function save() {
    if (!name.trim()) return setError('Add the agency’s name.');
    if (!contactName.trim()) return setError('Add the person you deal with at the agency.');
    if (!phone.trim() && !email.trim())
      return setError('Add a WhatsApp number or email so their messages can be matched.');
    const clash = agenciesOf(state).find(
      (a) =>
        (phone.trim() && normalisePhone(a.contact.phone) === normalisePhone(phone)) ||
        (email.trim() && normaliseEmail(a.contact.email) === normaliseEmail(email)),
    );
    if (clash) return setError(`${clash.name} already uses this number or email.`);
    const id = actions.addAgency({
      name: name.trim(),
      city: city.trim() || '—',
      about: '',
      specialities: specialities.length ? specialities : ['Food'],
      contact: {
        name: contactName.trim(),
        role: role.trim() || 'Manager',
        phone: phone.trim() || undefined,
        email: email.trim() || undefined,
      },
      feePercent: Math.max(0, Math.min(50, Number(fee) || 0)),
      terms: terms.trim(),
      notes: '',
    });
    if (params.fromConversation) {
      actions.linkConversation(params.fromConversation, { agencyId: id });
      showToast({
        icon: 'check',
        title: `${name.trim()} added`,
        body: 'The conversation is now linked to the agency. Add their creators next.',
      });
      router.back();
    } else {
      showToast({ icon: 'check', title: `${name.trim()} added to Agencies` });
      router.replace(`/agency/${id}` as Href);
    }
  }

  return (
    <Screen
      tab="agencies"
      footer={<Button testID="save-agency" label="Save agency" onPress={save} />}
    >
      <BackRow
        label={params.fromConversation ? 'Inbox' : 'Agencies'}
        icon={
          <Ionicons
            name={params.fromConversation ? 'mail-outline' : 'business-outline'}
            size={18}
            color={colors.text}
          />
        }
      />
      <Title>Add agency</Title>
      {params.fromConversation ? (
        <Notice
          icon="link-outline"
          title="From an unmatched conversation"
          body="Saving links the conversation to this agency. Future messages from the same number or email match automatically."
        />
      ) : null}
      <Field
        testID="agency-name"
        label="Agency name"
        value={name}
        onChangeText={setName}
        placeholder="e.g. Kettle & Co. Talent"
      />
      <Field label="City" value={city} onChangeText={setCity} placeholder="e.g. Delhi" />
      <Text style={[type.label, { marginBottom: 6 }]}>Creators they represent</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 8, marginBottom: space.md }}>
        {SPECIALITIES.map((x) => (
          <Chip
            key={x}
            label={x}
            tone="green"
            active={specialities.includes(x)}
            onPress={() => toggle(x)}
          />
        ))}
      </View>
      <Field
        testID="agency-contact"
        label="Who you deal with"
        value={contactName}
        onChangeText={setContactName}
        placeholder="Full name"
      />
      <Field
        label="Their role"
        value={role}
        onChangeText={setRole}
        placeholder="e.g. Talent manager"
      />
      <Field
        testID="agency-phone"
        label="WhatsApp number"
        value={phone}
        onChangeText={setPhone}
        placeholder="+91 98xxx xxxxx"
        keyboardType="phone-pad"
      />
      <Field
        testID="agency-email"
        label="Email"
        value={email}
        onChangeText={setEmail}
        placeholder="name@agency.in"
        keyboardType="email-address"
        autoCapitalize="none"
      />
      <Field
        testID="agency-fee"
        label="Management fee (%)"
        hint="What the agency adds to creator fees. 10–20% is common."
        value={fee}
        onChangeText={setFee}
        keyboardType="number-pad"
      />
      <Field
        label="Terms"
        value={terms}
        onChangeText={setTerms}
        placeholder="Payment, usage rights, barter"
        multiline
      />
      {error ? <Text style={[type.body, { color: colors.danger }]}>{error}</Text> : null}
    </Screen>
  );
}
