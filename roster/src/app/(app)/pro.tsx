// Studio Pro: what it adds over Studio Monthly, where to try each feature, and the upgrade.
import Ionicons from '@expo/vector-icons/Ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { router, type Href } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { BackRow, Screen } from '../../components/chrome';
import { ProBadge, useIsPro } from '../../components/pro';
import { startProTour } from '../../components/tour';
import { Button, Pill, SectionHeader } from '../../components/ui';
import { groupIndian } from '../../lib/format';
import { PLANS, PRO_FEATURES, PRO_ROADMAP } from '../../store/plans';
import { useStore } from '../../store/store';
import { colors, GRADIENT_NAVY, radius, space, type } from '../../theme';

const COMPARE: { label: string; studio: boolean }[] = [
  { label: 'WhatsApp + email inbox', studio: true },
  { label: 'Campaigns, drafts, PR kits', studio: true },
  { label: 'Spend and results report', studio: true },
  { label: 'Customer loyalty', studio: true },
  { label: 'Collavue Guide (AI help)', studio: true },
  { label: 'Creator codes and footfall', studio: false },
  { label: 'Creator scorecards', studio: false },
  { label: 'Results from Instagram', studio: false },
  { label: 'Deadline reminders', studio: false },
  { label: 'Reply assistant', studio: false },
  { label: 'Loyalty Pro', studio: false },
];

export default function ProScreen() {
  const pro = useIsPro();
  const { actions } = useStore();
  return (
    <Screen
      tab="account"
      footer={
        pro ? (
          <Button
            testID="pro-active"
            label="Studio Pro is active"
            icon="checkmark-circle"
            variant="secondary"
            onPress={() => router.back()}
          />
        ) : (
          <Button
            testID="pro-upgrade"
            label={`Upgrade · ₹${groupIndian(PLANS.pro.price)} a month`}
            icon="diamond-outline"
            variant="pro"
            onPress={() => router.push({ pathname: '/subscribe', params: { tier: 'pro' } })}
          />
        )
      }
    >
      <BackRow
        label="Account"
        icon={<Ionicons name="person-outline" size={18} color={colors.text} />}
      />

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
          {pro ? <Pill label="Your plan" tone="green" icon="checkmark" /> : null}
        </View>
        <Text style={s.heroTitle}>{PLANS.pro.tagline}</Text>
        <Text style={s.heroBody}>
          Studio Monthly runs your bookings with influencer agencies. Studio Pro shows what they
          brought in: café visits and sales from each agency and creator, and loyalty that keeps
          those customers coming back.
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', marginTop: space.md }}>
          <Text style={s.price}>₹{groupIndian(PLANS.pro.price)}</Text>
          <Text style={s.per}> / month</Text>
        </View>
        <Text style={s.heroSmall}>
          Per brand workspace. Studio Monthly is ₹{groupIndian(PLANS.studio.price)}. Illustrative
          prices, taxes extra.
        </Text>
      </LinearGradient>

      <SectionHeader
        title="What Pro adds"
        action={
          pro ? (
            <Pressable
              testID="pro-tour-start"
              onPress={() => startProTour(actions.setProTour)}
              hitSlop={8}
            >
              <Text style={{ color: colors.proText, fontWeight: '800', fontSize: 15 }}>
                Take the tour ›
              </Text>
            </Pressable>
          ) : undefined
        }
      />
      {PRO_FEATURES.map((f) => (
        <Pressable
          key={f.key}
          testID={`pro-feature-${f.key}`}
          onPress={() => router.push(f.href as Href)}
          style={({ pressed }) => [s.feature, pressed && { backgroundColor: colors.surfaceAlt }]}
        >
          <View style={s.featureIcon}>
            <Ionicons name={f.icon} size={21} color={colors.proText} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={type.h3}>{f.title}</Text>
            <Text style={[type.small, { color: colors.text, marginTop: 2 }]}>{f.body}</Text>
            <Text style={s.where}>
              {pro ? 'Try it' : 'Preview'}: {f.where} ›
            </Text>
          </View>
        </Pressable>
      ))}

      <SectionHeader title="Compare plans" />
      <View style={s.table}>
        <View style={[s.tr, s.th]}>
          <Text style={[s.td, s.tdLabel, { fontWeight: '800' }]}>Feature</Text>
          <Text style={[s.td, s.tdPlan]}>Studio</Text>
          <Text style={[s.td, s.tdPlan, { color: colors.proText }]}>Pro</Text>
        </View>
        {COMPARE.map((row, i) => (
          <View key={row.label} style={[s.tr, i % 2 === 1 && { backgroundColor: colors.bg }]}>
            <Text style={[s.td, s.tdLabel]}>{row.label}</Text>
            <View style={[s.td, s.tdPlan]}>
              {row.studio ? (
                <Ionicons name="checkmark" size={18} color={colors.successText} />
              ) : (
                <Text style={{ color: colors.textFaint }}>—</Text>
              )}
            </View>
            <View style={[s.td, s.tdPlan]}>
              <Ionicons name="checkmark" size={18} color={colors.proText} />
            </View>
          </View>
        ))}
        <View style={[s.tr, { borderBottomWidth: 0 }]}>
          <Text style={[s.td, s.tdLabel, { fontWeight: '800' }]}>Per month</Text>
          <Text style={[s.td, s.tdPlan, { fontWeight: '800' }]}>
            ₹{groupIndian(PLANS.studio.price)}
          </Text>
          <Text style={[s.td, s.tdPlan, { fontWeight: '800', color: colors.proText }]}>
            ₹{groupIndian(PLANS.pro.price)}
          </Text>
        </View>
      </View>

      <SectionHeader title="Coming next" />
      <Text style={[type.small, { marginBottom: space.sm }]}>
        Planned for later phases. Not part of this demo.
      </Text>
      {PRO_ROADMAP.map((r) => (
        <View key={r} style={{ flexDirection: 'row', gap: 8, marginBottom: 6 }}>
          <Ionicons name="time-outline" size={17} color={colors.textMuted} />
          <Text style={[type.body, { flex: 1, color: colors.textMuted }]}>{r}</Text>
        </View>
      ))}

      <Text style={[type.tiny, { marginTop: space.lg }]}>
        In the demo, suggested replies and summaries are written by simple rules, Instagram results
        and WhatsApp messages are simulated, and no payment is taken. In production, replies come
        from an AI model and Instagram results need each creator to connect their account.
      </Text>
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
  heroBody: { color: 'rgba(255,255,255,0.86)', fontSize: 15, lineHeight: 21, marginTop: 6 },
  price: { color: colors.white, fontSize: 34, fontWeight: '800', letterSpacing: -1 },
  per: { color: 'rgba(255,255,255,0.86)', fontSize: 14, marginBottom: 6 },
  heroSmall: { color: 'rgba(255,255,255,0.66)', fontSize: 12, marginTop: 2 },
  feature: {
    flexDirection: 'row',
    gap: 12,
    paddingVertical: 14,
    paddingHorizontal: 4,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.borderStrong,
  },
  featureIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.proSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  where: { color: colors.primary, fontWeight: '700', fontSize: 13.5, marginTop: 6 },
  table: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    overflow: 'hidden',
    backgroundColor: colors.surface,
  },
  tr: {
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  th: { backgroundColor: colors.surfaceAlt },
  td: { paddingVertical: 10, paddingHorizontal: 10, fontSize: 14, color: colors.text },
  tdLabel: { flex: 1 },
  tdPlan: { width: 66, textAlign: 'center', alignItems: 'center', fontWeight: '700' },
});
