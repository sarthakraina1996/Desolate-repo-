// Simulated checkout for Studio Monthly or Studio Pro. No payment is taken in the demo: Pay walks
// through the steps a real payment goes through, then turns the plan on. Studio Pro then opens the
// welcome screen, which unlocks each Pro feature.
import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Text, View, type ScrollViewInstance } from 'react-native';

import { BackRow, Screen } from '../../components/chrome';
import { ProBadge } from '../../components/pro';
import { Button, Card, Chip, Divider, Title } from '../../components/ui';
import { fmtDate, groupIndian } from '../../lib/format';
import { PLANS } from '../../store/plans';
import { useNow, useStore } from '../../store/store';
import type { PlanTier } from '../../store/types';
import { colors, space, type } from '../../theme';

/** What each payment method goes through before the money arrives. */
const PAY_STEPS: Record<string, string[]> = {
  UPI: ['Payment request sent to your UPI app', 'Approved in your UPI app', 'Payment received'],
  Card: ['Card details checked', 'One-time password confirmed', 'Payment received'],
  'Net banking': ['Opened your bank’s page', 'Payment approved by your bank', 'Payment received'],
};
const STEP_MS = 800;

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
  // Payment in progress: how many steps are done. Leaving the screen part-way cancels it.
  const [done, setDone] = useState<number | null>(null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const scrollRef = useRef<ScrollViewInstance | null>(null);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  const steps = [
    ...PAY_STEPS[method],
    tier === 'pro' ? 'Turning on Studio Pro' : 'Activating Studio Monthly',
  ];

  function pay() {
    setDone(0);
    scrollRef.current?.scrollTo({ y: 0, animated: true });
    steps.forEach((_, i) => {
      timers.current.push(setTimeout(() => setDone(i + 1), STEP_MS * (i + 1)));
    });
    timers.current.push(setTimeout(finish, STEP_MS * steps.length + 300));
  }

  function finish() {
    actions.activateSubscription(tier);
    if (tier === 'pro') {
      router.replace({ pathname: '/pro-welcome', params: { fresh: '1', method } });
      return;
    }
    showToast({
      icon: 'check',
      title: `${plan.name} is active`,
      body: `Renews on ${fmtDate(renews.getTime())}`,
    });
    router.back();
  }

  return (
    <Screen
      tab="account"
      scrollRef={scrollRef}
      footer={
        <Button
          testID="pay"
          label={done == null ? `Pay ${rupees(total)} · simulated` : 'Processing payment…'}
          variant={tier === 'pro' ? 'pro' : 'primary'}
          disabled={done != null}
          onPress={pay}
        />
      }
    >
      <BackRow
        label={tier === 'pro' ? 'Studio Pro' : 'Account'}
        icon={<Ionicons name="person-outline" size={18} color={colors.text} />}
      />
      <Title>{tier === 'pro' ? 'Upgrade to Studio Pro' : 'Activate Studio Monthly'}</Title>
      {done != null ? (
        <Card testID="payment-progress" style={{ marginBottom: space.md }}>
          <Text style={[type.h3, { marginBottom: space.sm }]}>
            Paying {rupees(total)} by {method}
          </Text>
          {steps.map((label, i) => (
            <View
              key={label}
              testID={i < done ? `pay-step-done-${i}` : undefined}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 }}
            >
              <View style={{ width: 22, alignItems: 'center' }}>
                {i < done ? (
                  <Ionicons name="checkmark-circle" size={22} color={colors.successText} />
                ) : i === done ? (
                  <ActivityIndicator size="small" color={colors.primary} />
                ) : (
                  <Ionicons name="ellipse-outline" size={20} color={colors.textFaint} />
                )}
              </View>
              <Text
                style={[
                  type.body,
                  i > done && { color: colors.textMuted },
                  i < done && { fontWeight: '700' },
                ]}
              >
                {label}
              </Text>
            </View>
          ))}
          <Text style={[type.tiny, { marginTop: 6 }]}>
            Simulated: no money moves in the demo. Leaving this screen cancels the payment.
          </Text>
        </Card>
      ) : null}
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
              color={tier === 'pro' ? colors.pro : colors.successText}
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
        {Object.keys(PAY_STEPS).map((m) => (
          <Chip
            key={m}
            label={m}
            tone="green"
            active={method === m}
            onPress={() => done == null && setMethod(m)}
          />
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
