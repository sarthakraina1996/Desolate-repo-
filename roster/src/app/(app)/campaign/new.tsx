// New campaign: name, budget, brief and dates, then choose creators.
import Ionicons from '@expo/vector-icons/Ionicons';
import { router, type Href } from 'expo-router';
import { useMemo, useState } from 'react';
import { Text, View } from 'react-native';

import { BackRow, Screen, WorkspaceSwitcher } from '../../../components/chrome';
import { CoverPicker, type CoverValue } from '../../../components/cover';
import { GuideLink } from '../../../components/guide';
import { Button, Field, SelectField, Title } from '../../../components/ui';
import { DAY_MS, fmtDay, parseAmount, startOfDay } from '../../../lib/format';
import { useNow, useStore } from '../../../store/store';
import { colors, type } from '../../../theme';

export default function NewCampaign() {
  const { actions } = useStore();
  const now = useNow();
  const [name, setName] = useState('');
  const [budget, setBudget] = useState('');
  const [brief, setBrief] = useState('');
  const [start, setStart] = useState(`${startOfDay(now)}`);
  const [end, setEnd] = useState(`${startOfDay(now) + 14 * DAY_MS}`);
  const [error, setError] = useState('');
  const [cover, setCover] = useState<CoverValue>({ cover: 'cover' });

  const dates = useMemo(
    () =>
      Array.from({ length: 90 }, (_, i) => startOfDay(now) + i * DAY_MS).map((t) => ({
        value: `${t}`,
        label: fmtDay(t),
      })),
    [now],
  );

  function next() {
    if (!name.trim()) return setError('Give the campaign a name.');
    if (!parseAmount(budget)) return setError('Add a campaign budget.');
    if (Number(end) < Number(start)) return setError('The end date must be after the start date.');
    const id = actions.createCampaign({
      name: name.trim(),
      brief: brief.trim(),
      budget: parseAmount(budget),
      startDate: Number(start) + 9 * 60 * 60 * 1000,
      endDate: Number(end) + 21 * 60 * 60 * 1000,
      cover: cover.cover ?? 'cover',
      coverUri: cover.coverUri,
    });
    router.replace(`/campaign/${id}/choose` as Href);
  }

  return (
    <Screen
      tab="campaigns"
      footer={<Button testID="choose-creators" label="Book through an agency" onPress={next} />}
    >
      <BackRow
        label="Campaigns"
        icon={<Ionicons name="megaphone-outline" size={18} color={colors.text} />}
      />
      <WorkspaceSwitcher />
      <Title>New campaign</Title>
      <CoverPicker testID="change-cover" value={cover} onChange={setCover} height={130} />
      <Field
        testID="campaign-name"
        label="Campaign name"
        value={name}
        onChangeText={setName}
        placeholder="e.g. Winter Coffee Edit"
      />
      <Field
        testID="campaign-budget"
        label="Campaign budget"
        prefix="₹"
        value={budget}
        onChangeText={(v) => setBudget(v.replace(/[^\d]/g, ''))}
        keyboardType="number-pad"
        placeholder="24000"
      />
      <Field
        testID="campaign-brief"
        label="Brief"
        value={brief}
        onChangeText={setBrief}
        placeholder="What should creators show and say?"
        multiline
      />
      <GuideLink testID="guide-link-brief" question="How do I write a good brief?" />
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <View style={{ flex: 1 }}>
          <SelectField label="Starts" value={start} options={dates} onChange={setStart} />
        </View>
        <View style={{ flex: 1 }}>
          <SelectField label="Ends" value={end} options={dates} onChange={setEnd} />
        </View>
      </View>
      {error ? <Text style={[type.body, { color: colors.danger }]}>{error}</Text> : null}
    </Screen>
  );
}
