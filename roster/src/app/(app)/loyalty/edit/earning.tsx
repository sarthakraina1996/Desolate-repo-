// Loyalty setup, step 2: how customers earn, with a live example bill.
import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Text, View } from 'react-native';

import { BackRow, Screen } from '../../../../components/chrome';
import { showDialog } from '../../../../components/dialog';
import {
  goToStep,
  LoyaltySteps,
  StepFooter,
  TypeIcon,
  useLoyaltyDraft,
} from '../../../../components/loyalty';
import { Chip, Field, SelectField, Title } from '../../../../components/ui';
import { groupIndian, parseAmount } from '../../../../lib/format';
import { earnFor, formatBalance, minBill, TYPE_INFO } from '../../../../store/loyalty';
import { useStore } from '../../../../store/store';
import type { LoyaltyProgram } from '../../../../store/types';
import { colors, radius, space, type } from '../../../../theme';

const EXPIRY = [
  { value: '3', label: '3 months' },
  { value: '6', label: '6 months' },
  { value: '12', label: '12 months' },
  { value: '24', label: '24 months' },
  { value: '0', label: 'Never' },
];

const num = (n: number) => (n ? `${n}` : '');

export default function LoyaltyEarning() {
  const { actions } = useStore();
  const draft = useLoyaltyDraft();
  const [sample, setSample] = useState(450);
  const set = (change: (d: LoyaltyProgram) => LoyaltyProgram) => actions.updateLoyaltyDraft(change);
  const earned = earnFor(draft, sample);

  function next() {
    const problem =
      draft.type === 'points' && draft.points.rupeesPerPoint < 1
        ? 'Set how many rupees earn one point.'
        : draft.type === 'visits' && draft.visits.pointsPerVisit < 1
          ? 'Set the points each visit earns.'
          : draft.type === 'cashback' && (draft.cashback.percent < 1 || draft.cashback.percent > 50)
            ? 'Cashback must be between 1% and 50%.'
            : draft.type === 'cashback' && draft.cashback.maxPerBill < 1
              ? 'Set the most cashback one bill can earn.'
              : '';
    if (problem) return showDialog({ title: 'One more thing', body: problem });
    goToStep(2);
  }

  return (
    <Screen
      tab="index"
      footer={
        <StepFooter step={1} nextLabel="Next: rewards" nextTestID="next-rewards" onNext={next} />
      }
    >
      <BackRow
        label="Customer loyalty"
        icon={<Ionicons name="gift-outline" size={18} color={colors.text} />}
      />
      <LoyaltySteps step={1} />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: space.md }}>
        <TypeIcon type={draft.type} active />
        <View style={{ flex: 1 }}>
          <Title style={{ marginTop: 0, marginBottom: 0, fontSize: 26 }}>How customers earn</Title>
          <Text style={type.small}>{TYPE_INFO[draft.type].title}</Text>
        </View>
      </View>

      {draft.type === 'points' ? (
        <>
          <Field
            testID="rupees-per-point"
            label="Rupees spent for 1 point"
            prefix="₹"
            keyboardType="number-pad"
            value={num(draft.points.rupeesPerPoint)}
            onChangeText={(v) =>
              set((d) => ({ ...d, points: { ...d.points, rupeesPerPoint: parseAmount(v) } }))
            }
            hint="The common standard is ₹1 = 1 point."
          />
          <Field
            label="Minimum bill to earn"
            prefix="₹"
            keyboardType="number-pad"
            value={num(draft.points.minBill)}
            onChangeText={(v) =>
              set((d) => ({ ...d, points: { ...d.points, minBill: parseAmount(v) } }))
            }
          />
          <Field
            label="Welcome bonus (points)"
            keyboardType="number-pad"
            value={num(draft.points.welcomeBonus)}
            onChangeText={(v) =>
              set((d) => ({ ...d, points: { ...d.points, welcomeBonus: parseAmount(v) } }))
            }
            hint="Given once, when a customer joins."
          />
          <SelectField
            label="Points expire after"
            value={`${draft.points.expiryMonths}`}
            options={EXPIRY}
            onChange={(v) =>
              set((d) => ({ ...d, points: { ...d.points, expiryMonths: Number(v) } }))
            }
          />
        </>
      ) : null}

      {draft.type === 'visits' ? (
        <>
          <Field
            testID="points-per-visit"
            label="Points per visit"
            keyboardType="number-pad"
            value={num(draft.visits.pointsPerVisit)}
            onChangeText={(v) =>
              set((d) => ({ ...d, visits: { ...d.visits, pointsPerVisit: parseAmount(v) } }))
            }
            hint="Common practice is 100 points a visit."
          />
          <Field
            label="Minimum bill to count a visit"
            prefix="₹"
            keyboardType="number-pad"
            value={num(draft.visits.minBill)}
            onChangeText={(v) =>
              set((d) => ({ ...d, visits: { ...d.visits, minBill: parseAmount(v) } }))
            }
          />
          <Field
            label="Welcome bonus (points)"
            keyboardType="number-pad"
            value={num(draft.visits.welcomeBonus)}
            onChangeText={(v) =>
              set((d) => ({ ...d, visits: { ...d.visits, welcomeBonus: parseAmount(v) } }))
            }
          />
          <SelectField
            label="Points expire after"
            value={`${draft.visits.expiryMonths}`}
            options={EXPIRY}
            onChange={(v) =>
              set((d) => ({ ...d, visits: { ...d.visits, expiryMonths: Number(v) } }))
            }
          />
        </>
      ) : null}

      {draft.type === 'cashback' ? (
        <>
          <Field
            testID="cashback-percent"
            label="Cashback on each bill"
            keyboardType="number-pad"
            value={num(draft.cashback.percent)}
            onChangeText={(v) =>
              set((d) => ({ ...d, cashback: { ...d.cashback, percent: parseAmount(v) } }))
            }
            right={<Text style={type.body}>%</Text>}
          />
          <Field
            label="Most cashback on one bill"
            prefix="₹"
            keyboardType="number-pad"
            value={num(draft.cashback.maxPerBill)}
            onChangeText={(v) =>
              set((d) => ({ ...d, cashback: { ...d.cashback, maxPerBill: parseAmount(v) } }))
            }
          />
          <Field
            label="Minimum bill to earn"
            prefix="₹"
            keyboardType="number-pad"
            value={num(draft.cashback.minBill)}
            onChangeText={(v) =>
              set((d) => ({ ...d, cashback: { ...d.cashback, minBill: parseAmount(v) } }))
            }
          />
          <SelectField
            label="Cashback expires after"
            value={`${draft.cashback.expiryMonths}`}
            options={EXPIRY}
            onChange={(v) =>
              set((d) => ({ ...d, cashback: { ...d.cashback, expiryMonths: Number(v) } }))
            }
          />
        </>
      ) : null}

      <View
        style={{
          backgroundColor: colors.successSoft,
          borderRadius: radius.lg,
          padding: space.lg,
          marginTop: space.sm,
        }}
      >
        <Text style={type.label}>Try a bill</Text>
        <View style={{ flexDirection: 'row', marginTop: 8, marginBottom: 10 }}>
          {[250, 450, 900].map((b) => (
            <Chip
              key={b}
              label={`₹${groupIndian(b)}`}
              tone="green"
              active={sample === b}
              onPress={() => setSample(b)}
            />
          ))}
        </View>
        <Text
          testID="earn-preview"
          style={{ fontSize: 22, fontWeight: '800', color: colors.primary }}
        >
          {earned
            ? `A ₹${groupIndian(sample)} bill earns ${formatBalance(draft, earned)}`
            : `A ₹${groupIndian(sample)} bill earns nothing (minimum ₹${groupIndian(minBill(draft))})`}
        </Text>
      </View>
    </Screen>
  );
}
