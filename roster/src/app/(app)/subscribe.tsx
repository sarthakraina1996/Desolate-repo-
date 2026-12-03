// Simulated checkout for Studio Monthly or Studio Pro. No payment is taken in the demo.
import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';

import { BackRow, Screen } from '../../components/chrome';
import { ProBadge } from '../../components/pro';
import { Button, Card, Chip, Divider, Title } from '../../components/ui';
import { fmtDate, groupIndian } from '../../lib/format';
import { PLANS } from '../../store/plans';
import { useNow, useStore } from '../../store/store';
import type { PlanTier } from '../../store/types';
import { colors, space, type } from '../../theme';

function rupees(n: number) {
  const whole = Math.floor(n);
  const paise = Math.round((n - whole) * 100);
  return `₹${groupIndian(whole)}${paise ? `.${paise.toString().padStart(2, '0')}` : ''}`;
}

export default function SubscribeScreen() {
  const params = useLocalSearchParams<{ tier?: string }>();
  const tier: PlanTier = params.tier === 'pro' ? 'pro' : 'studio';
  const plan = PLANS[tier];
  const { state, actions, showToast } = useStore();
  const now = useNow();
  const [method, setMethod] = useState('UPI');
  const price = plan.price;
  const gst = Math.round(price * 0.18 * 100) / 100;
  const total = price + gst;
  const renews = new Date(now);
  renews.setMonth(renews.getMonth() + 1);
  const upgrading = tier === 'pro' && state.subscription.status === 'active';

  function pay() {
    actions.activateSubscription(tier);
    showToast({
      icon: 'check',
      title: `${plan.name} is active`,
      body:
        tier === 'pro'
          ? 'Pro features are unlocked across Roster.'
          : `Renews on ${fmtDate(renews.getTime())}`,
    });
    router.back();
  }

  return (
    <Screen
      tab="account"
      footer={
        <Button
          testID="pay"
          label={`Pay ${rupees(total)} · simulated`}
          variant={tier === 'pro' ? 'saffron' : 'primary'}
          onPress={pay}
        />
      }
    >
      <BackRow
        label={tier === 'pro' ? 'Studio Pro' : 'Account'}
        icon={<Ionicons name="person-outline" size={18} color={colors.text} />}
      />
      <Title>{tier === 'pro' ? 'Upgrade to Studio Pro' : 'Activate Studio Monthly'}</Title>
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Text style={type.h2}>{plan.name}</Text>
          {tier === 'pro' ? <ProBadge /> : null}
        </View>
        <Text style={[type.small, { marginBottom: space.md }]}>
          For {state.workspace.name} · one brand workspace
        </Text>
        {plan.features.map((f) => (
          <View key={f} style={{ flexDirection: 'row', gap: 8, marginBottom: 8 }}>
            <Ionicons
              name="checkmark-circle"
              size={20}
              color={tier === 'pro' ? colors.saffron : colors.greenText}
            />
            <Text style={[type.body, { flex: 1 }]}>{f}</Text>
          </View>
        ))}
        <Divider style={{ marginVertical: space.md }} />
        <Line label={plan.name} value={rupees(price)} />
        <Line label="GST (18%)" value={rupees(gst)} />
        <Line label="Due today" value={rupees(total)} bold />
        <Text style={[type.tiny, { marginTop: 6 }]}>
          {upgrading
            ? `Your plan changes today and renews monthly on ${fmtDate(renews.getTime())}. In production, unused days of Studio Monthly are credited.`
            : `Renews monthly on ${fmtDate(renews.getTime())}. Cancel any time; access continues to the end of the paid month.`}
        </Text>
      </Card>
      <Text style={[type.label, { marginTop: space.lg, marginBottom: 8 }]}>Pay with</Text>
      <View style={{ flexDirection: 'row' }}>
        {['UPI', 'Card', 'Net banking'].map((m) => (
          <Chip key={m} label={m} tone="green" active={method === m} onPress={() => setMethod(m)} />
        ))}
      </View>
      <Text style={[type.small, { marginTop: space.lg }]}>
        Demo only: no payment is taken. In production this is a real payment through the chosen
        billing provider.
      </Text>
    </Screen>
  );
}

function Line({ label, value, bold }: { label: string; value: string; bold?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 }}>
      <Text style={[type.body, bold && { fontWeight: '800' }]}>{label}</Text>
      <Text style={[type.body, { fontWeight: bold ? '800' : '600' }]}>{value}</Text>
    </View>
  );
}
