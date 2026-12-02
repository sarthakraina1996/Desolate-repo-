// PR kits for a campaign: which gifted creators have been sent a kit and whether it arrived.
import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';

import { BackRow, Screen, WorkspaceSwitcher } from '../../../../components/chrome';
import { showDialog } from '../../../../components/dialog';
import {
  Avatar,
  Button,
  CampaignLinkBar,
  EmptyState,
  OptionSheet,
  Pill,
  Title,
  TruckIcon,
} from '../../../../components/ui';
import { inr, parseAmount } from '../../../../lib/format';
import { photos } from '../../../../lib/images';
import { collabsForCampaign, creatorById } from '../../../../store/selectors';
import { useStore } from '../../../../store/store';
import type { Collab } from '../../../../store/types';
import { colors, radius, space, type } from '../../../../theme';

function KitStatus({ collab }: { collab: Collab }) {
  const g = collab.gift;
  if (!g) return null;
  if (g.deliveredAt) return <Pill label="Delivered" tone="green" icon="checkmark" />;
  if (g.dispatchedAt)
    return (
      <View style={[s.transit]}>
        <TruckIcon size={16} color={colors.saffronText} />
        <Text style={{ color: colors.saffronText, fontWeight: '700', fontSize: 13 }}>
          In transit
        </Text>
      </View>
    );
  return <Pill label={g.preparedAt ? 'Prepared' : 'Not dispatched'} tone="grey" />;
}

export default function KitsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { state, actions, showToast } = useStore();
  const [picker, setPicker] = useState(false);
  const campaign = state.campaigns.find((c) => c.id === id);
  if (!campaign) {
    return (
      <Screen tab="campaigns">
        <BackRow />
        <EmptyState icon="gift-outline" title="Campaign not found" />
      </Screen>
    );
  }
  const kits = collabsForCampaign(state, campaign.id).filter((c) => c.gift);
  const pending = kits.filter((c) => !c.gift?.dispatchedAt);
  const total = kits.reduce(
    (sum, c) => sum + (c.gift?.dispatchedAt ? (c.gift.cost ?? 0) + (c.gift.courierCost ?? 0) : 0),
    0,
  );

  function dispatch(collabId: string) {
    const col = kits.find((c) => c.id === collabId);
    const cr = creatorById(state, col?.creatorId);
    showDialog({
      title: `Dispatch to ${cr?.name ?? 'creator'}`,
      body: 'Courier cost for this kit (₹).',
      input: { initial: '120' },
      actions: [
        { label: 'Cancel', style: 'cancel' },
        {
          label: 'Log dispatch',
          style: 'primary',
          onPress: (v) => {
            actions.updateGift(
              collabId,
              {
                dispatchedAt: actions.now(),
                preparedAt: col?.gift?.preparedAt ?? actions.now(),
                courierCost: parseAmount(v),
              },
              'Tasting kit dispatched',
            );
            showToast({
              icon: 'check',
              title: 'Dispatch logged',
              body: `${cr?.name}'s kit is in transit.`,
            });
          },
        },
      ],
    });
  }

  return (
    <Screen
      tab="campaigns"
      footer={
        <Button
          testID="log-dispatch"
          label={pending.length ? 'Log dispatch' : 'All kits dispatched'}
          disabled={!pending.length}
          onPress={() => setPicker(true)}
        />
      }
    >
      <BackRow />
      <WorkspaceSwitcher />
      <CampaignLinkBar name={campaign.name} onPress={() => router.back()} />
      <Title style={{ marginTop: space.md }}>PR kits</Title>
      <Image source={photos.kit} style={s.photo} resizeMode="cover" />
      {kits.length === 0 ? (
        <EmptyState
          icon="gift-outline"
          title="No gifted creators"
          body="Choose Paid + gifting or Barter in an agreement to send a kit."
        />
      ) : (
        kits.map((col) => {
          const cr = creatorById(state, col.creatorId);
          return (
            <Pressable
              key={col.id}
              testID={`kit-${col.creatorId}`}
              onPress={() => router.push(`/collab/${col.id}/kit` as Href)}
              style={({ pressed }) => [s.row, pressed && { backgroundColor: colors.surfaceAlt }]}
            >
              {cr ? <Avatar name={cr.name} avatar={cr.avatar} size={60} /> : null}
              <View style={{ flex: 1, marginLeft: 14, gap: 6 }}>
                <Text style={[type.h3, { fontSize: 18, fontWeight: '800' }]}>{cr?.name}</Text>
                <KitStatus collab={col} />
              </View>
              <Ionicons name="chevron-forward" size={22} color={colors.text} />
            </Pressable>
          );
        })
      )}
      <Text style={[type.small, { marginTop: space.md }]}>
        Dispatched kits so far: {inr(total)} including courier.
      </Text>
      <OptionSheet
        visible={picker}
        title="Which kit was dispatched?"
        options={pending.map((c) => {
          const cr = creatorById(state, c.creatorId);
          return {
            value: c.id,
            label: cr?.name ?? 'Creator',
            description: `${c.gift?.item} · ${inr(c.gift?.cost ?? 0)}`,
            left: cr ? <Avatar name={cr.name} avatar={cr.avatar} size={32} /> : undefined,
          };
        })}
        onSelect={dispatch}
        onClose={() => setPicker(false)}
      />
    </Screen>
  );
}

const s = StyleSheet.create({
  photo: { width: '100%', height: 200, borderRadius: radius.lg, marginBottom: space.sm },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.borderStrong,
  },
  transit: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    backgroundColor: colors.saffronSoft,
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
});
