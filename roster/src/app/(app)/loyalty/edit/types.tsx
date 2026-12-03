// Loyalty setup, step 1: choose the program type (points based, visit based or cashback).
import Ionicons from '@expo/vector-icons/Ionicons';
import { router, type Href } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { BackRow, Screen } from '../../../../components/chrome';
import {
  goToStep,
  LoyaltySteps,
  StepFooter,
  TypeIcon,
  useLoyaltyDraft,
} from '../../../../components/loyalty';
import { Notice, Title } from '../../../../components/ui';
import { TYPE_INFO } from '../../../../store/loyalty';
import { useStore } from '../../../../store/store';
import type { LoyaltyType } from '../../../../store/types';
import { colors, radius, space, type } from '../../../../theme';

const TYPES: LoyaltyType[] = ['points', 'visits', 'cashback'];

export default function LoyaltyTypes() {
  const { state, actions } = useStore();
  const draft = useLoyaltyDraft();
  const switching = draft.type !== state.loyalty.program.type && state.loyalty.customers.length > 0;

  return (
    <Screen
      tab="index"
      footer={
        <StepFooter
          step={0}
          nextLabel="Next: earning"
          nextTestID="next-earning"
          onNext={() => goToStep(1)}
        />
      }
    >
      <BackRow
        label="Customer loyalty"
        icon={<Ionicons name="gift-outline" size={18} color={colors.text} />}
        onBack={() => {
          actions.discardLoyaltyDraft();
          if (router.canGoBack()) router.back();
          else router.navigate('/loyalty' as Href);
        }}
      />
      <LoyaltySteps step={0} />
      <Title style={{ marginBottom: 4 }}>Choose a loyalty type</Title>
      <Text style={[type.small, { marginBottom: space.lg }]}>
        Pick how your customers earn. You can change it later.
      </Text>

      {TYPES.map((t) => {
        const info = TYPE_INFO[t];
        const selected = draft.type === t;
        return (
          <Pressable
            key={t}
            testID={`type-${t}`}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            onPress={() => actions.updateLoyaltyDraft((d) => ({ ...d, type: t }))}
            style={({ pressed }) => [s.card, selected && s.cardOn, pressed && { opacity: 0.9 }]}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
              <TypeIcon type={t} active={selected} size={48} />
              <View style={{ flex: 1 }}>
                <Text style={[type.h3, { fontSize: 19, fontWeight: '800' }]}>{info.title}</Text>
                <Text style={type.small}>{info.short}</Text>
              </View>
              <View style={[s.radio, selected && s.radioOn]}>
                {selected ? <Ionicons name="checkmark" size={16} color={colors.white} /> : null}
              </View>
            </View>
            <Text style={[type.body, { marginTop: 10 }]}>{info.description}</Text>
            <View style={s.example}>
              <Ionicons name="sparkles-outline" size={14} color={colors.accentText} />
              <Text style={{ color: colors.accentText, fontWeight: '700', fontSize: 14 }}>
                {info.example}
              </Text>
            </View>
          </Pressable>
        );
      })}

      {switching ? (
        <Notice
          icon="swap-horizontal-outline"
          title="Switching type"
          body={
            (draft.type === 'cashback') !== (state.loyalty.program.type === 'cashback')
              ? 'Points and cashback are kept apart. Customers keep their points, and cashback starts in a separate wallet at ₹0.'
              : 'Customers keep their points. Bills from now on earn under the new rules.'
          }
        />
      ) : null}
    </Screen>
  );
}

const s = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.border,
    borderRadius: radius.lg,
    padding: space.lg,
    marginBottom: space.md,
  },
  cardOn: { borderColor: colors.primary, backgroundColor: '#F8F4FF' },
  radio: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 2,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  example: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    backgroundColor: colors.accentSoft,
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
    marginTop: 10,
  },
});
