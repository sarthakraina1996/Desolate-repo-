// Loyalty setup, step 3: reward levels (points and visits) or how cashback is spent.
import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { BackRow, Screen } from '../../../../components/chrome';
import { showDialog } from '../../../../components/dialog';
import {
  goToStep,
  LoyaltySteps,
  rewardIcon,
  StepFooter,
  useLoyaltyDraft,
} from '../../../../components/loyalty';
import { Button, Chip, Field, Notice, Title, type IconName } from '../../../../components/ui';
import { groupIndian, parseAmount } from '../../../../lib/format';
import { rewardLabel, sortedRewards, usesPoints } from '../../../../store/loyalty';
import { uid, useStore } from '../../../../store/store';
import type { LoyaltyReward } from '../../../../store/types';
import { colors, radius, space, type } from '../../../../theme';

const KINDS: { kind: LoyaltyReward['kind']; label: string; icon: IconName }[] = [
  { kind: 'free_item', label: 'Free item', icon: 'cafe-outline' },
  { kind: 'flat_off', label: '₹ off', icon: 'pricetag-outline' },
  { kind: 'percent_off', label: '% off', icon: 'ticket-outline' },
];

export default function LoyaltyRewards() {
  const { actions } = useStore();
  const draft = useLoyaltyDraft();
  const [kind, setKind] = useState<LoyaltyReward['kind']>('free_item');
  const [title, setTitle] = useState('');
  const [value, setValue] = useState('');
  const [cost, setCost] = useState('');
  const rewards = sortedRewards(draft);

  function addReward() {
    const c = parseAmount(cost);
    const v = parseAmount(value);
    if (kind === 'free_item' && !title.trim())
      return showDialog({ title: 'Name the reward', body: 'For example “Free cold brew”.' });
    if (kind !== 'free_item' && !v)
      return showDialog({
        title: 'Add the discount',
        body: kind === 'flat_off' ? 'How many rupees off?' : 'What percentage off?',
      });
    if (kind === 'percent_off' && v > 100)
      return showDialog({ title: 'Too high', body: 'A percentage discount can’t be over 100%.' });
    if (!c)
      return showDialog({
        title: 'Set the points needed',
        body: 'How many points does a customer need for this reward?',
      });
    const reward: LoyaltyReward = {
      id: uid('rw'),
      kind,
      title:
        kind === 'free_item'
          ? title.trim()
          : kind === 'flat_off'
            ? `₹${groupIndian(v)} off`
            : `${v}% off`,
      value: kind === 'free_item' ? undefined : v,
      cost: c,
    };
    actions.updateLoyaltyDraft((d) => ({ ...d, rewards: [...d.rewards, reward] }));
    setTitle('');
    setValue('');
    setCost('');
  }

  function next() {
    if (usesPoints(draft) && draft.rewards.length === 0) {
      return showDialog({
        title: 'Add a reward',
        body: 'Customers need at least one reward to aim for.',
      });
    }
    goToStep(3);
  }

  const perVisit = draft.type === 'visits' ? draft.visits.pointsPerVisit : 0;
  const perRupee = draft.type === 'points' ? draft.points.rupeesPerPoint : 0;
  const effort = (c: number) =>
    perVisit
      ? `about ${Math.ceil(c / perVisit)} visits`
      : perRupee
        ? `about ₹${groupIndian(c * perRupee)} spent`
        : '';

  return (
    <Screen
      tab="index"
      footer={
        <StepFooter step={2} nextLabel="Next: review" nextTestID="next-review" onNext={next} />
      }
    >
      <BackRow
        label="Customer loyalty"
        icon={<Ionicons name="gift-outline" size={18} color={colors.text} />}
      />
      <LoyaltySteps step={2} />

      {usesPoints(draft) ? (
        <>
          <Title style={{ marginBottom: 4 }}>Reward levels</Title>
          <Text style={[type.small, { marginBottom: space.md }]}>
            What customers can spend their points on.
          </Text>
          <Notice
            icon="bulb-outline"
            title="Keep the first reward low"
            body="Customers who redeem early come back more often. Make the cheapest reward reachable in two or three visits."
          />
          {rewards.map((r, i) => (
            <View key={r.id} style={s.reward} testID={`reward-row-${i}`}>
              <View style={s.rewardIcon}>
                <Ionicons name={rewardIcon(r.kind)} size={22} color={colors.saffron} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={type.h3}>{rewardLabel(r)}</Text>
                <Text style={type.small}>
                  {groupIndian(r.cost)} points{effort(r.cost) ? ` · ${effort(r.cost)}` : ''}
                </Text>
              </View>
              <Pressable
                accessibilityLabel={`Remove ${r.title}`}
                hitSlop={10}
                onPress={() =>
                  actions.updateLoyaltyDraft((d) => ({
                    ...d,
                    rewards: d.rewards.filter((x) => x.id !== r.id),
                  }))
                }
              >
                <Ionicons name="trash-outline" size={20} color={colors.danger} />
              </Pressable>
            </View>
          ))}

          <View style={s.add}>
            <Text style={[type.label, { marginBottom: 8 }]}>Add a reward</Text>
            <View style={{ flexDirection: 'row', marginBottom: space.md }}>
              {KINDS.map((k) => (
                <Chip
                  key={k.kind}
                  label={k.label}
                  tone="green"
                  active={kind === k.kind}
                  onPress={() => setKind(k.kind)}
                />
              ))}
            </View>
            {kind === 'free_item' ? (
              <Field
                testID="reward-title"
                label="Reward"
                placeholder="e.g. Free cold brew"
                value={title}
                onChangeText={setTitle}
              />
            ) : (
              <Field
                testID="reward-value"
                label={kind === 'flat_off' ? 'Rupees off' : 'Percent off'}
                prefix={kind === 'flat_off' ? '₹' : undefined}
                right={kind === 'percent_off' ? <Text style={type.body}>%</Text> : undefined}
                keyboardType="number-pad"
                value={value}
                onChangeText={(v) => setValue(v.replace(/[^\d]/g, ''))}
              />
            )}
            <Field
              testID="reward-cost"
              label="Points needed"
              keyboardType="number-pad"
              value={cost}
              onChangeText={(v) => setCost(v.replace(/[^\d]/g, ''))}
              hint={
                parseAmount(cost) && effort(parseAmount(cost))
                  ? `Reachable in ${effort(parseAmount(cost))}`
                  : undefined
              }
            />
            <Button
              testID="add-reward"
              label="Add reward"
              icon="add"
              variant="secondary"
              onPress={addReward}
            />
          </View>
        </>
      ) : (
        <>
          <Title style={{ marginBottom: 4 }}>Using cashback</Title>
          <Text style={[type.small, { marginBottom: space.md }]}>
            Cashback sits in the customer’s wallet and pays part of a later bill.
          </Text>
          <Field
            testID="max-redeem"
            label="Most of one bill that cashback can pay"
            keyboardType="number-pad"
            value={draft.cashback.maxRedeemPercent ? `${draft.cashback.maxRedeemPercent}` : ''}
            onChangeText={(v) =>
              actions.updateLoyaltyDraft((d) => ({
                ...d,
                cashback: { ...d.cashback, maxRedeemPercent: Math.min(100, parseAmount(v)) },
              }))
            }
            right={<Text style={type.body}>%</Text>}
          />
          <Field
            label="Minimum wallet balance to use it"
            prefix="₹"
            keyboardType="number-pad"
            value={draft.cashback.minRedeem ? `${draft.cashback.minRedeem}` : ''}
            onChangeText={(v) =>
              actions.updateLoyaltyDraft((d) => ({
                ...d,
                cashback: { ...d.cashback, minRedeem: parseAmount(v) },
              }))
            }
          />
          <Notice
            tone="green"
            icon="calculator-outline"
            title={`On a ₹600 bill, up to ₹${groupIndian(Math.floor((600 * draft.cashback.maxRedeemPercent) / 100))} can be paid with cashback`}
            body={`Only once the wallet holds at least ₹${groupIndian(draft.cashback.minRedeem)}.`}
          />
        </>
      )}
    </Screen>
  );
}

const s = StyleSheet.create({
  reward: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: 14,
    marginBottom: 8,
  },
  rewardIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.saffronSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  add: {
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.borderStrong,
    borderRadius: radius.lg,
    padding: space.lg,
    marginTop: space.md,
  },
});
