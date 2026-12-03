// Loyalty setup, step 4: check the program, see what customers receive, then go live.
import Ionicons from '@expo/vector-icons/Ionicons';
import { router, type Href } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { BackRow, Screen } from '../../../../components/chrome';
import {
  LoyaltySteps,
  rewardIcon,
  StepFooter,
  TypeIcon,
  useLoyaltyDraft,
} from '../../../../components/loyalty';
import { Card, KeyValueRow, SectionHeader, Title } from '../../../../components/ui';
import { groupIndian } from '../../../../lib/format';
import {
  earnRule,
  expiryMonths,
  minBill,
  rewardLabel,
  sortedRewards,
  TYPE_INFO,
  usesPoints,
  welcomeBonus,
} from '../../../../store/loyalty';
import { useStore } from '../../../../store/store';
import type { LoyaltyProgram } from '../../../../store/types';
import { colors, radius, space, type } from '../../../../theme';

function welcomeMessage(p: LoyaltyProgram, brand: string) {
  const first = sortedRewards(p)[0];
  const lines = [
    `Welcome to ${brand} Rewards!`,
    `You earn ${earnRule(p).replace(/^1 point/, 'a point')}.`,
  ];
  if (usesPoints(p) && first)
    lines.push(`${groupIndian(first.cost)} points get you ${rewardLabel(first).toLowerCase()}.`);
  if (!usesPoints(p)) lines.push('Use your cashback on your next visit.');
  if (welcomeBonus(p))
    lines.push(`We’ve added ${groupIndian(welcomeBonus(p))} welcome points to get you started.`);
  return lines.join(' ');
}

export default function LoyaltyReview() {
  const { state, actions, showToast } = useStore();
  const draft = useLoyaltyDraft();
  const live = state.loyalty.program.status === 'live';
  const months = expiryMonths(draft);

  function save() {
    actions.saveLoyaltyDraft();
    showToast({
      icon: 'check',
      title: live ? 'Loyalty program updated' : 'Loyalty program is live',
      body: `${TYPE_INFO[draft.type].title} · ${earnRule(draft)}`,
    });
    router.dismissTo('/loyalty' as Href);
  }

  return (
    <Screen
      tab="index"
      footer={
        <StepFooter
          step={3}
          nextLabel={live ? 'Save changes' : 'Save and go live'}
          nextTestID="save-loyalty"
          onNext={save}
        />
      }
    >
      <BackRow
        label="Customer loyalty"
        icon={<Ionicons name="gift-outline" size={18} color={colors.text} />}
      />
      <LoyaltySteps step={3} />
      <Title>Review</Title>

      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 6 }}>
          <TypeIcon type={draft.type} active />
          <View style={{ flex: 1 }}>
            <Text style={type.h2}>{TYPE_INFO[draft.type].title}</Text>
            <Text style={type.small}>{earnRule(draft)}</Text>
          </View>
        </View>
        <KeyValueRow
          icon="receipt-outline"
          label="Minimum bill"
          value={`₹${groupIndian(minBill(draft))}`}
        />
        {usesPoints(draft) ? (
          <KeyValueRow
            icon="sparkles-outline"
            label="Welcome bonus"
            value={`${groupIndian(welcomeBonus(draft))} points`}
          />
        ) : (
          <KeyValueRow
            icon="wallet-outline"
            label="Spending it"
            value={`Up to ${draft.cashback.maxRedeemPercent}% of a bill, from ₹${groupIndian(draft.cashback.minRedeem)}`}
          />
        )}
        <KeyValueRow
          icon="hourglass-outline"
          label="Expiry"
          value={months ? `${months} months` : 'Never'}
        />
      </Card>

      {usesPoints(draft) ? (
        <>
          <SectionHeader title="Reward levels" />
          {sortedRewards(draft).map((r) => (
            <View key={r.id} style={s.reward}>
              <Ionicons name={rewardIcon(r.kind)} size={20} color={colors.accent} />
              <Text style={[type.body, { flex: 1, fontWeight: '600' }]}>{rewardLabel(r)}</Text>
              <Text style={[type.body, { fontWeight: '800', color: colors.primary }]}>
                {groupIndian(r.cost)} pts
              </Text>
            </View>
          ))}
        </>
      ) : null}

      <SectionHeader title="What customers receive" />
      <View style={s.chat}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8 }}>
          <Ionicons name="logo-whatsapp" size={18} color={colors.whatsapp} />
          <Text style={type.small}>WhatsApp from {state.workspace.name}</Text>
        </View>
        <View style={s.bubble}>
          <Text style={[type.body, { lineHeight: 23 }]}>
            {welcomeMessage(draft, state.workspace.name)}
          </Text>
        </View>
        <Text style={[type.tiny, { marginTop: 8 }]}>
          Sent when a customer joins. In production this is an approved WhatsApp template message.
        </Text>
      </View>
    </Screen>
  );
}

const s = StyleSheet.create({
  reward: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.borderStrong,
  },
  chat: { backgroundColor: '#ECE5D8', borderRadius: radius.lg, padding: space.lg },
  bubble: {
    backgroundColor: colors.surface,
    borderRadius: 14,
    borderTopLeftRadius: 4,
    padding: 12,
    alignSelf: 'flex-start',
    maxWidth: '92%',
  },
});
