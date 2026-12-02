// Kit tracking for a gifted product: prepared → dispatched → delivered, with gift and courier costs.
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { Text, View } from 'react-native';

import { BackRow, Screen } from '../../../../components/chrome';
import { showDialog } from '../../../../components/dialog';
import {
  Avatar,
  Button,
  EmptyState,
  KeyValueRow,
  SectionHeader,
  Timeline,
  Title,
  TruckIcon,
} from '../../../../components/ui';
import { fmtShort, inr, parseAmount } from '../../../../lib/format';
import { creatorById } from '../../../../store/selectors';
import { useStore } from '../../../../store/store';
import { colors, space, type } from '../../../../theme';

export default function KitScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { state, actions, showToast } = useStore();
  const collab = state.collabs.find((c) => c.id === id);
  const creator = creatorById(state, collab?.creatorId);

  if (!collab) {
    return (
      <Screen tab="campaigns">
        <BackRow />
        <EmptyState icon="gift-outline" title="Not found" />
      </Screen>
    );
  }
  const gift = collab.gift;

  const head = (
    <BackRow
      label={`${creator?.name ?? ''}${gift ? ` · ${gift.item}` : ''}`}
      icon={creator ? <Avatar name={creator.name} avatar={creator.avatar} size={26} /> : undefined}
    />
  );

  if (!gift) {
    return (
      <Screen tab="campaigns">
        {head}
        <Title>Kit tracking</Title>
        <EmptyState
          icon="gift-outline"
          title="No gift in this agreement"
          body="Choose Paid + gifting or Barter to send a PR kit."
        />
        <Button
          label="Edit agreement"
          variant="secondary"
          onPress={() => router.push(`/collab/${collab.id}/agreement` as Href)}
        />
      </Screen>
    );
  }

  function logDispatch() {
    showDialog({
      title: 'Log dispatch',
      body: 'Courier cost for this kit (₹).',
      input: { initial: `${gift?.courierCost || 120}` },
      actions: [
        { label: 'Cancel', style: 'cancel' },
        {
          label: 'Dispatched',
          style: 'primary',
          onPress: (v) => {
            actions.updateGift(
              collab!.id,
              {
                dispatchedAt: actions.now(),
                preparedAt: gift?.preparedAt ?? actions.now(),
                courierCost: parseAmount(v),
              },
              'Tasting kit dispatched',
            );
            showToast({
              icon: 'check',
              title: 'Dispatch logged',
              body: 'Gift and courier costs now count toward spend.',
            });
          },
        },
      ],
    });
  }

  function addNote() {
    showDialog({
      title: 'Delivery note',
      input: { placeholder: 'e.g. Left with the building guard', multiline: true },
      actions: [
        { label: 'Cancel', style: 'cancel' },
        {
          label: 'Save note',
          style: 'primary',
          onPress: (v) =>
            v.trim() &&
            actions.updateGift(collab!.id, {
              notes: [...(gift?.notes ?? []), { at: actions.now(), text: v.trim() }],
            }),
        },
      ],
    });
  }

  let action: React.ReactNode;
  if (!gift.preparedAt) {
    action = (
      <Button
        label="Mark kit prepared"
        onPress={() => actions.updateGift(collab.id, { preparedAt: actions.now() }, 'Kit prepared')}
      />
    );
  } else if (!gift.dispatchedAt) {
    action = <Button testID="log-dispatch" label="Log dispatch" onPress={logDispatch} />;
  } else if (!gift.deliveredAt) {
    action = (
      <Button
        testID="mark-delivered"
        label="Mark delivered"
        onPress={() => {
          actions.updateGift(collab.id, { deliveredAt: actions.now() }, 'Tasting kit delivered');
          showToast({ icon: 'check', title: 'Kit delivered' });
        }}
      />
    );
  } else {
    action = <Button testID="add-note" label="Add delivery note" onPress={addNote} />;
  }

  return (
    <Screen tab="campaigns" footer={action}>
      {head}
      <Title>Kit tracking</Title>
      <View style={{ marginTop: space.sm }}>
        <Timeline
          large
          items={[
            {
              label: 'Kit prepared',
              meta: gift.preparedAt ? fmtShort(gift.preparedAt) : undefined,
              done: !!gift.preparedAt,
            },
            {
              label: 'Dispatched',
              meta: gift.dispatchedAt ? fmtShort(gift.dispatchedAt) : undefined,
              done: !!gift.dispatchedAt,
            },
            {
              label: 'Delivered',
              meta: gift.deliveredAt ? fmtShort(gift.deliveredAt) : undefined,
              done: !!gift.deliveredAt,
            },
          ]}
        />
      </View>
      <KeyValueRow icon="gift-outline" label="Gift cost" value={inr(gift.cost)} />
      <KeyValueRow
        customIcon={<TruckIcon size={21} />}
        label="Courier"
        value={gift.courierCost ? inr(gift.courierCost) : '—'}
      />
      {gift.courier ? (
        <KeyValueRow icon="business-outline" label="Sent with" value={gift.courier} />
      ) : null}
      {gift.notes.length ? (
        <>
          <SectionHeader title="Notes" />
          {gift.notes.map((n, i) => (
            <View key={`${n.at}-${i}`} style={{ marginBottom: 10 }}>
              <Text style={type.body}>{n.text}</Text>
              <Text style={type.tiny}>{fmtShort(n.at)}</Text>
            </View>
          ))}
        </>
      ) : null}
      {gift.deliveredAt && gift.notes.length === 0 ? (
        <Text style={[type.small, { marginTop: space.md, color: colors.textMuted }]}>
          No delivery notes yet.
        </Text>
      ) : null}
    </Screen>
  );
}
