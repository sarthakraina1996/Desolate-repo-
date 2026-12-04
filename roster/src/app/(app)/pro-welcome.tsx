// After paying for Studio Pro: the receipt, each Pro feature unlocking in turn, and the tour.
import Ionicons from '@expo/vector-icons/Ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { BackRow, Screen } from '../../components/chrome';
import { ProBadge, useIsPro } from '../../components/pro';
import { startProTour } from '../../components/tour';
import { Button, Card, Pill, SectionHeader } from '../../components/ui';
import { fmtDate, groupIndian } from '../../lib/format';
import { PLANS, PRO_FEATURES } from '../../store/plans';
import { useStore } from '../../store/store';
import { colors, GRADIENT_NAVY, radius, space, type } from '../../theme';

const UNLOCK_MS = 650;

function rupees(n: number) {
  const whole = Math.floor(n);
  const paise = Math.round((n - whole) * 100);
  return `₹${groupIndian(whole)}${paise ? `.${paise.toString().padStart(2, '0')}` : ''}`;
}

export default function ProWelcomeScreen() {
  const params = useLocalSearchParams<{ fresh?: string; method?: string }>();
  const { state, actions } = useStore();
  const pro = useIsPro();
  const n = PRO_FEATURES.length;
  // Straight after payment the features unlock one by one; opened later, they are all on.
  const [unlocked, setUnlocked] = useState(params.fresh === '1' ? 0 : n);
  useEffect(() => {
    if (unlocked >= n) return;
    const t = setTimeout(() => setUnlocked((u) => u + 1), UNLOCK_MS);
    return () => clearTimeout(t);
  }, [unlocked, n]);
  const allDone = unlocked >= n;

  const sub = state.subscription;
  const price = PLANS.pro.price;
  const total = price + Math.round(price * 0.18 * 100) / 100;
  const done = () => (router.canDismiss() ? router.dismissAll() : router.back());

  if (!pro) {
    return (
      <Screen tab="account">
        <BackRow label="Account" />
        <Card>
          <Text style={type.h3}>Studio Pro isn’t active</Text>
          <Text style={[type.small, { marginTop: 4, marginBottom: space.md }]}>
            This workspace is on {sub.plan}.
          </Text>
          <Button
            label="See Studio Pro"
            variant="pro"
            onPress={() => router.replace('/pro' as Href)}
          />
        </Card>
      </Screen>
    );
  }

  return (
    <Screen
      tab="account"
      footer={
        allDone ? (
          <View style={{ gap: 10 }}>
            <Button
              testID="start-tour"
              label="Take the tour"
              icon="play-circle-outline"
              variant="pro"
              onPress={() => startProTour(actions.setProTour)}
            />
            <Button testID="welcome-done" label="Done" variant="ghost" onPress={done} />
          </View>
        ) : (
          <Button
            testID="unlocking"
            label={`Unlocking your features · ${unlocked} of ${n}`}
            variant="pro"
            disabled
          />
        )
      }
    >
      <LinearGradient
        colors={GRADIENT_NAVY}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={s.hero}
      >
        <View
          style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
        >
          <ProBadge label="STUDIO PRO" />
          <Pill label="Active" tone="green" icon="checkmark" />
        </View>
        <Text style={s.heroTitle} testID="pro-welcome">
          You’re on Studio Pro
        </Text>
        <Text style={s.heroBody}>
          Payment received: {rupees(total)} including GST
          {params.method ? ` by ${params.method}` : ''}.
          {sub.renewsAt ? ` Renews on ${fmtDate(sub.renewsAt)}.` : ''}
        </Text>
        <Text style={s.heroSmall}>
          Everything in Studio Monthly is still included. Demo: no payment was taken.
        </Text>
      </LinearGradient>

      <SectionHeader
        title={allDone ? `Unlocked for ${state.workspace.name}` : 'Unlocking…'}
        action={
          <Text style={s.count} testID="unlocked-count">
            {unlocked} of {n}
          </Text>
        }
      />
      <View style={s.track}>
        <View style={[s.fill, { width: `${(unlocked / n) * 100}%` }]} />
      </View>

      {PRO_FEATURES.map((f, i) => {
        const on = i < unlocked;
        const current = i === unlocked;
        return (
          <Pressable
            key={f.key}
            testID={on ? `unlocked-${f.key}` : `locked-${f.key}`}
            disabled={!on}
            onPress={() => router.push(f.href as Href)}
            accessibilityRole="button"
            accessibilityLabel={`${f.title}. ${on ? 'Unlocked. Open' : 'Unlocking'}`}
            style={({ pressed }) => [s.row, on && s.rowOn, pressed && { opacity: 0.8 }]}
          >
            <View style={[s.icon, on && s.iconOn]}>
              {on ? (
                <Ionicons name={f.icon} size={20} color={colors.proText} />
              ) : current ? (
                <ActivityIndicator size="small" color={colors.proText} />
              ) : (
                <Ionicons name="lock-closed" size={17} color={colors.textFaint} />
              )}
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[type.h3, !on && { color: colors.textMuted }]}>{f.title}</Text>
              <Text style={[type.small, on && { color: colors.primary, fontWeight: '700' }]}>
                {on ? `Open: ${f.where} ›` : current ? 'Unlocking…' : 'Locked'}
              </Text>
            </View>
            {on ? <Ionicons name="checkmark-circle" size={24} color={colors.successText} /> : null}
          </Pressable>
        );
      })}

      {allDone ? (
        <Card testID="pro-all-unlocked" style={{ marginTop: space.md }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Ionicons name="sparkles" size={20} color={colors.proText} />
            <Text style={type.h3}>Everything in Studio Pro is on</Text>
          </View>
          <Text style={[type.small, { color: colors.text, marginTop: 6 }]}>
            Your whole team sees these features on every phone and computer signed in to{' '}
            {state.workspace.name}, from now on. Take the tour to see each one in your own data, or
            open any feature above.
          </Text>
        </Card>
      ) : null}
    </Screen>
  );
}

const s = StyleSheet.create({
  hero: { borderRadius: radius.lg, padding: space.xl, marginTop: space.sm },
  heroTitle: {
    color: colors.white,
    fontSize: 26,
    fontWeight: '800',
    letterSpacing: -0.5,
    marginTop: space.md,
  },
  heroBody: { color: 'rgba(255,255,255,0.9)', fontSize: 15, lineHeight: 21, marginTop: 6 },
  heroSmall: { color: 'rgba(255,255,255,0.66)', fontSize: 12, marginTop: 8 },
  count: { color: colors.proText, fontWeight: '800', fontSize: 14 },
  track: {
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.surfaceAlt,
    overflow: 'hidden',
    marginBottom: space.md,
  },
  fill: { height: 6, borderRadius: 3, backgroundColor: colors.pro },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    marginBottom: 10,
  },
  rowOn: { borderColor: colors.proBorder, backgroundColor: colors.proSoft },
  icon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconOn: { backgroundColor: colors.surface },
});
