// Simulated checkout for Studio Monthly. No payment is taken in the demo.
import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';

import { BackRow, Screen } from '../../components/chrome';
import { Button, Card, Chip, Divider, Title } from '../../components/ui';
import { fmtDate, groupIndian } from '../../lib/format';
import { useNow, useStore } from '../../store/store';
import { colors, space, type } from '../../theme';

const FEATURES = [
  'One inbox for WhatsApp Business and the PR mailbox',
  'Creators, campaigns and agreements',
  'Draft reviews, follow-ups and PR kit tracking',
  'Campaign spend and results report',
];

function rupees(n: number) {
  const whole = Math.floor(n);
  const paise = Math.round((n - whole) * 100);
  return `₹${groupIndian(whole)}${paise ? `.${paise.toString().padStart(2, '0')}` : ''}`;
}

export default function SubscribeScreen() {
  const { state, actions, showToast } = useStore();
  const now = useNow();
  const [method, setMethod] = useState('UPI');
  const price = state.subscription.pricePerMonth;
  const gst = Math.round(price * 0.18 * 100) / 100;
  const total = price + gst;
  const renews = new Date(now);
  renews.setMonth(renews.getMonth() + 1);

  function pay() {
    actions.activateSubscription();
    showToast({
      icon: 'check',
      title: 'Studio Monthly is active',
      body: `Renews on ${fmtDate(renews.getTime())}`,
    });
    router.back();
  }

  return (
    <Screen
      tab="account"
      footer={<Button testID="pay" label={`Pay ${rupees(total)} · simulated`} onPress={pay} />}
    >
      <BackRow
        label="Account"
        icon={<Ionicons name="person-outline" size={18} color={colors.text} />}
      />
      <Title>Activate Studio Monthly</Title>
      <Card>
        <Text style={type.h2}>Studio Monthly</Text>
        <Text style={[type.small, { marginBottom: space.md }]}>
          For {state.workspace.name} · one brand workspace
        </Text>
        {FEATURES.map((f) => (
          <View key={f} style={{ flexDirection: 'row', gap: 8, marginBottom: 8 }}>
            <Ionicons name="checkmark-circle" size={20} color={colors.greenText} />
            <Text style={[type.body, { flex: 1 }]}>{f}</Text>
          </View>
        ))}
        <Divider style={{ marginVertical: space.md }} />
        <Line label="Studio Monthly" value={rupees(price)} />
        <Line label="GST (18%)" value={rupees(gst)} />
        <Line label="Due today" value={rupees(total)} bold />
        <Text style={[type.tiny, { marginTop: 6 }]}>
          Renews monthly on {fmtDate(renews.getTime())}. Cancel any time; access continues to the
          end of the paid month.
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
