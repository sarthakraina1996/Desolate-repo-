// Choose creators for a campaign, then record each creator's agreement.
import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { BackRow, Screen } from '../../../../components/chrome';
import { Avatar, Button, EmptyState, Title } from '../../../../components/ui';
import { collabsForCampaign } from '../../../../store/selectors';
import { useStore } from '../../../../store/store';
import { colors, radius, space, type } from '../../../../theme';

export default function ChooseCreators() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { state, actions } = useStore();
  const [q, setQ] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const campaign = state.campaigns.find((c) => c.id === id);

  if (!campaign) {
    return (
      <Screen tab="campaigns">
        <BackRow />
        <EmptyState icon="megaphone-outline" title="Campaign not found" />
      </Screen>
    );
  }

  const already = new Set(collabsForCampaign(state, campaign.id).map((c) => c.creatorId));
  const list = state.creators.filter(
    (c) => !q || `${c.name} ${c.niche} ${c.city}`.toLowerCase().includes(q.toLowerCase()),
  );

  function toggle(cid: string) {
    setPicked((p) => (p.includes(cid) ? p.filter((x) => x !== cid) : [...p, cid]));
  }

  function add() {
    if (!campaign || !picked.length) return;
    const ids = actions.addCreatorsToCampaign(campaign.id, picked);
    const [first, ...rest] = ids;
    router.replace({
      pathname: '/collab/[id]/agreement',
      params: { id: first, queue: rest.join(','), flow: 'wizard' },
    });
  }

  return (
    <Screen
      tab="campaigns"
      footer={
        <Button
          testID="add-picked"
          label={
            picked.length
              ? `Add ${picked.length} creator${picked.length > 1 ? 's' : ''}`
              : 'Select creators'
          }
          disabled={!picked.length}
          onPress={add}
        />
      }
    >
      <BackRow
        label={campaign.name}
        icon={<Ionicons name="megaphone-outline" size={18} color={colors.text} />}
      />
      <Title>Choose creators</Title>
      <View style={s.search}>
        <Ionicons name="search-outline" size={22} color={colors.text} />
        <TextInput
          value={q}
          onChangeText={setQ}
          placeholder="Search creators"
          placeholderTextColor={colors.textMuted}
          style={s.input}
        />
      </View>
      {list.map((c) => {
        const isIn = already.has(c.id);
        const on = picked.includes(c.id);
        return (
          <Pressable
            key={c.id}
            testID={`pick-${c.id}`}
            disabled={isIn}
            onPress={() => toggle(c.id)}
            style={[s.row, isIn && { opacity: 0.55 }]}
          >
            <Avatar name={c.name} avatar={c.avatar} size={64} />
            <View style={{ flex: 1, marginLeft: 14 }}>
              <Text style={[type.h3, { fontSize: 19, fontWeight: '800' }]}>{c.name}</Text>
              <Text style={[type.body, { color: colors.textMuted }]}>
                {isIn ? 'Already in this campaign' : `${c.niche} · ${c.city}`}
              </Text>
            </View>
            <View
              style={[
                s.box,
                (on || isIn) && { backgroundColor: colors.primary, borderColor: colors.primary },
              ]}
            >
              {on || isIn ? <Ionicons name="checkmark" size={22} color={colors.white} /> : null}
            </View>
          </Pressable>
        );
      })}
      <Text style={[type.small, { marginTop: space.md }]}>
        Next, you record each creator’s fee, deliverable, gift and deadline for this campaign.
      </Text>
    </Screen>
  );
}

const s = StyleSheet.create({
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.pill,
    paddingHorizontal: 14,
    gap: 10,
    marginBottom: space.sm,
    backgroundColor: colors.surface,
  },
  input: { flex: 1, fontSize: 17, paddingVertical: 11, color: colors.text },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.borderStrong,
  },
  box: {
    width: 32,
    height: 32,
    borderRadius: 7,
    borderWidth: 2,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
