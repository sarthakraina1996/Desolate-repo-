// Pieces shared by the customer loyalty screens.
import Ionicons from '@expo/vector-icons/Ionicons';
import { router, type Href } from 'expo-router';
import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { TYPE_INFO, type Tier } from '../store/loyalty';
import { useStore } from '../store/store';
import type { LoyaltyProgram, LoyaltyReward, LoyaltyType } from '../store/types';
import { colors, space } from '../theme';
import { Button, type IconName } from './ui';

const ICONS = { star: 'star', footsteps: 'footsteps', wallet: 'wallet' } as const;

const REWARD_ICONS: Record<LoyaltyReward['kind'], IconName> = {
  free_item: 'cafe-outline',
  flat_off: 'pricetag-outline',
  percent_off: 'ticket-outline',
};

export const rewardIcon = (k: LoyaltyReward['kind']): IconName => REWARD_ICONS[k];

export function TypeIcon({
  type,
  size = 44,
  active,
}: {
  type: LoyaltyType;
  size?: number;
  active?: boolean;
}) {
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: active ? colors.primary : colors.accentSoft,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Ionicons
        name={ICONS[TYPE_INFO[type].icon]}
        size={size * 0.48}
        color={active ? colors.white : colors.accent}
      />
    </View>
  );
}

const STEPS = [
  { path: '/loyalty/edit/types', label: 'Type' },
  { path: '/loyalty/edit/earning', label: 'Earning' },
  { path: '/loyalty/edit/rewards', label: 'Rewards' },
  { path: '/loyalty/edit/review', label: 'Review' },
];

/** Four steps, as in Reelo's loyalty setup: type → earning → rewards → review. */
export function LoyaltySteps({ step }: { step: number }) {
  return (
    <View style={s.steps} accessibilityLabel={`Step ${step + 1} of ${STEPS.length}`}>
      {STEPS.map((st, i) => {
        const done = i < step;
        const current = i === step;
        return (
          <View key={st.label} style={s.step}>
            <View
              style={[
                s.bar,
                (done || current) && { backgroundColor: current ? colors.accent : colors.primary },
              ]}
            />
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              {done ? <Ionicons name="checkmark-circle" size={14} color={colors.primary} /> : null}
              <Text style={[s.stepLabel, current && { color: colors.text, fontWeight: '800' }]}>
                {st.label}
              </Text>
            </View>
          </View>
        );
      })}
    </View>
  );
}

/** The program being edited: the saved draft if one exists, else a fresh copy of the live program. */
export function useLoyaltyDraft(): LoyaltyProgram {
  const { state, actions } = useStore();
  const hasDraft = !!state.loyalty.draft;
  useEffect(() => {
    if (!hasDraft) actions.startLoyaltyEdit();
    // Only on arrival: after saving, the draft is cleared on purpose.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return state.loyalty.draft ?? state.loyalty.program;
}

export function StepFooter({
  step,
  onNext,
  nextLabel,
  nextTestID,
}: {
  step: number;
  onNext: () => void;
  nextLabel: string;
  nextTestID?: string;
}) {
  const { actions } = useStore();
  return (
    <View style={{ flexDirection: 'row', gap: 10 }}>
      <Button
        label={step === 0 ? 'Cancel' : 'Back'}
        variant="secondary"
        style={{ flex: 1 }}
        onPress={() => {
          if (step === 0) {
            actions.discardLoyaltyDraft();
            router.dismissTo('/loyalty' as Href);
          } else {
            router.back();
          }
        }}
      />
      <Button testID={nextTestID} label={nextLabel} style={{ flex: 2 }} onPress={onNext} />
    </View>
  );
}

export const goToStep = (n: number) => router.push(STEPS[n].path as Href);

const TIER_COLORS: Record<Tier['id'], { bg: string; fg: string }> = {
  silver: { bg: '#ECEAE5', fg: '#57534B' },
  gold: { bg: '#F8E7B0', fg: '#7A5600' },
  platinum: { bg: '#2E3440', fg: '#F2F4F8' },
};

/** Silver, Gold or Platinum (Loyalty Pro). */
export function TierPill({ tier }: { tier: Tier }) {
  const c = TIER_COLORS[tier.id];
  return (
    <View style={[s.tier, { backgroundColor: c.bg }]} accessibilityLabel={`${tier.name} tier`}>
      <Ionicons name={tier.id === 'platinum' ? 'diamond' : 'medal'} size={11} color={c.fg} />
      <Text style={[s.tierText, { color: c.fg }]}>{tier.name}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  tier: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 3,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  tierText: { fontSize: 12, fontWeight: '800' },
  steps: { flexDirection: 'row', gap: 6, marginTop: space.xs, marginBottom: space.md },
  step: { flex: 1, gap: 6 },
  bar: { height: 5, borderRadius: 3, backgroundColor: colors.border },
  stepLabel: { fontSize: 12.5, color: colors.textMuted, fontWeight: '600' },
});
