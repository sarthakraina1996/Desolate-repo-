// What the business looks for in a creator: the yardstick creator research judges fit against.
import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';

import { BackRow, Screen } from '../../../components/chrome';
import { Button, Chip, Field, Title } from '../../../components/ui';
import { parseAmount } from '../../../lib/format';
import { AGE_BANDS } from '../../../store/profiles';
import { businessOf } from '../../../store/research';
import { useStore } from '../../../store/store';
import { colors, space, type } from '../../../theme';

const AVOID = ['Betting', 'Alcohol', 'Tobacco', 'Crypto', 'Supplements'];

const words = (t: string) =>
  t
    .split(/[,\n]/)
    .map((w) => w.trim())
    .filter(Boolean);

export default function BusinessProfileScreen() {
  const { state, actions, showToast } = useStore();
  const start = businessOf(state);
  const [kind, setKind] = useState(start.kind);
  const [sells, setSells] = useState(start.sells.join(', '));
  const [areas, setAreas] = useState(start.areas.join(', '));
  const [ages, setAges] = useState<string[]>(start.ages);
  const [budget, setBudget] = useState(String(start.budget));
  const [avoid, setAvoid] = useState<string[]>(start.avoid);
  const [error, setError] = useState('');

  const toggle = (list: string[], set: (v: string[]) => void, v: string) =>
    set(list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

  function save() {
    const b = parseAmount(budget);
    if (!kind.trim()) return setError('Say what your business is, e.g. Café.');
    if (!words(sells).length) return setError('Add a few words for what you sell.');
    if (!words(areas).length) return setError('Add at least one city.');
    if (!b) return setError('Add your usual budget for one post.');
    actions.setBusiness({
      kind: kind.trim(),
      sells: words(sells),
      areas: words(areas),
      ages: ages.length ? ages : ['18-24', '25-34'],
      budget: b,
      avoid,
    });
    showToast({ icon: 'check', title: 'Saved', body: 'Fit scores now use these.' });
    router.back();
  }

  return (
    <Screen tab="agencies" footer={<Button testID="business-save" label="Save" onPress={save} />}>
      <BackRow
        label="Check an agency"
        icon={<Ionicons name="search-outline" size={18} color={colors.text} />}
      />
      <Title>What you look for</Title>
      <Text style={[type.body, { color: colors.textMuted, marginBottom: space.md }]}>
        Creator research judges every creator against this.
      </Text>
      <Field
        testID="business-kind"
        label="Your business"
        value={kind}
        onChangeText={setKind}
        placeholder="Café"
      />
      <Field
        testID="business-sells"
        label="What you sell"
        hint="Matched against their recent posts. Separate with commas."
        value={sells}
        onChangeText={setSells}
        multiline
      />
      <Field
        testID="business-areas"
        label="Where your customers are"
        hint="Cities, separated with commas."
        value={areas}
        onChangeText={setAreas}
      />
      <Text style={[type.label, { marginBottom: 6 }]}>Your customers’ ages</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 8, marginBottom: space.md }}>
        {AGE_BANDS.map((a) => (
          <Chip
            key={a}
            label={a.replace('-', '–')}
            tone="green"
            active={ages.includes(a)}
            onPress={() => toggle(ages, setAges, a)}
          />
        ))}
      </View>
      <Field
        testID="business-budget"
        label="Usual budget for one post"
        prefix="₹"
        keyboardType="number-pad"
        value={budget}
        onChangeText={setBudget}
      />
      <Text style={[type.label, { marginBottom: 6 }]}>Never be seen next to</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 8, marginBottom: space.md }}>
        {AVOID.map((a) => (
          <Chip
            key={a}
            label={a}
            tone="green"
            active={avoid.includes(a)}
            onPress={() => toggle(avoid, setAvoid, a)}
          />
        ))}
      </View>
      {error ? <Text style={[type.body, { color: colors.danger }]}>{error}</Text> : null}
    </Screen>
  );
}
