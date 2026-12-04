import Ionicons from '@expo/vector-icons/Ionicons';
import { router, type Href } from 'expo-router';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import { GuideOrb } from '../../../components/brand';
import { Screen } from '../../../components/chrome';
import { showDialog } from '../../../components/dialog';
import { goToPro, ProBadge } from '../../../components/pro';
import {
  Avatar,
  Button,
  Card,
  ChannelIcon,
  Divider,
  Pill,
  SectionHeader,
  Title,
  ToggleRow,
} from '../../../components/ui';
import { fmtDate, fmtDay, fmtTime, inr } from '../../../lib/format';
import { autoRepliesOf } from '../../../store/assistant';
import { ARTICLES, KNOWLEDGE_FOLDER, KNOWLEDGE_UPDATED } from '../../../store/guide';
import { learnedCount, learningOf } from '../../../store/learning';
import { earnRule, loyaltyStats, TYPE_INFO } from '../../../store/loyalty';
import { PLANS } from '../../../store/plans';
import { isPro, unreadCount } from '../../../store/selectors';
import { useNow, useStore } from '../../../store/store';
import type { Subscription } from '../../../store/types';
import { colors, radius, space, type } from '../../../theme';

function subscriptionStatus(sub: Subscription): {
  label: string;
  tone: 'green' | 'accent' | 'red';
} {
  switch (sub.status) {
    case 'active':
      return { label: 'Active', tone: 'green' };
    case 'trial':
      return { label: 'Free trial', tone: 'accent' };
    case 'cancelling':
      return { label: 'Cancels at period end', tone: 'red' };
    default:
      return { label: 'Lapsed', tone: 'red' };
  }
}

export default function AccountScreen() {
  const { state, actions } = useStore();
  const now = useNow();
  const sub = state.subscription;
  const status = subscriptionStatus(sub);
  const pro = isPro(state);
  const { whatsapp, email } = state.channels;

  function simulate(channel: 'whatsapp' | 'email') {
    const result = actions.simulateIncoming(channel);
    if (!result.ok) showDialog({ title: 'Channel disconnected', body: result.reason });
  }

  return (
    <Screen>
      <Title>Account</Title>

      <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <View style={s.wsIcon}>
          <Ionicons name="storefront-outline" size={26} color={colors.primary} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={type.h2}>{state.workspace.name}</Text>
          <Text style={type.small}>Brand workspace · {state.workspace.city}</Text>
        </View>
      </Card>

      {state.session ? (
        <Card testID="signed-in" style={{ marginTop: space.md }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
            <Avatar name={state.session.name} size={52} />
            <View style={{ flex: 1 }}>
              <Text style={type.h3}>{state.session.name}</Text>
              <Text style={type.small}>
                {state.session.role} · {state.session.email}
              </Text>
              <Text style={type.tiny}>
                Signed in {state.session.method === 'google' ? 'with Google' : 'with email'} ·{' '}
                {fmtDay(state.session.signedInAt)}
              </Text>
            </View>
          </View>
          <Button
            testID="sign-out"
            label="Sign out"
            icon="log-out-outline"
            variant="secondary"
            small
            style={{ alignSelf: 'flex-start', marginTop: space.md }}
            onPress={() =>
              showDialog({
                title: 'Sign out of Collavue?',
                body: 'Your demo data stays on this device. Sign in again to pick up where you left off.',
                actions: [
                  { label: 'Cancel', style: 'cancel' },
                  { label: 'Sign out', style: 'destructive', onPress: actions.signOut },
                ],
              })
            }
          />
        </Card>
      ) : null}

      <SectionHeader title="Subscription" />
      <Card testID="subscription-card">
        <View
          style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1 }}>
            <Text style={type.h2}>{sub.plan}</Text>
            {pro ? <ProBadge /> : null}
          </View>
          <Pill label={status.label} tone={status.tone} />
        </View>
        <Text style={[type.body, { marginTop: 6 }]}>
          <Text style={{ fontWeight: '800', fontSize: 22, color: colors.primary }}>
            {inr(sub.pricePerMonth)}
          </Text>
          <Text style={{ color: colors.textMuted }}> per brand workspace / month</Text>
        </Text>
        <Text style={[type.tiny, { marginTop: 2 }]}>
          Illustrative price, configurable before launch. Taxes extra.
        </Text>
        <Divider style={{ marginVertical: space.md }} />
        {sub.status === 'trial' && sub.trialEndsAt ? (
          <Row label="Trial ends" value={fmtDate(sub.trialEndsAt)} />
        ) : null}
        {sub.status === 'active' && sub.renewsAt ? (
          <Row label="Renews on" value={fmtDate(sub.renewsAt)} />
        ) : null}
        {sub.status === 'cancelling' && sub.cancelEffectiveAt ? (
          <>
            <Row label="Cancellation effective" value={fmtDate(sub.cancelEffectiveAt)} />
            <Text style={[type.small, { marginBottom: 8 }]}>
              Your team keeps full access until then. Nothing renews after that date.
            </Text>
          </>
        ) : null}
        {sub.invoices[0] ? (
          <Row
            label="Last payment"
            value={`${inr(sub.invoices[0].amount)} · ${fmtDate(sub.invoices[0].at)}`}
          />
        ) : null}
        <View style={{ gap: 10, marginTop: space.sm }}>
          {sub.status === 'trial' ? (
            <Button
              testID="activate"
              label={`Activate ${sub.plan}`}
              onPress={() => router.push({ pathname: '/subscribe', params: { tier: sub.tier } })}
            />
          ) : null}
          {!pro && sub.status !== 'lapsed' ? (
            <Button
              testID="upgrade-pro"
              label="Upgrade to Studio Pro"
              icon="diamond-outline"
              variant="pro"
              onPress={goToPro}
            />
          ) : null}
          {pro && sub.status === 'active' ? (
            <Button
              testID="downgrade"
              label="Change to Studio Monthly"
              variant="secondary"
              onPress={() =>
                showDialog({
                  title: 'Change to Studio Monthly?',
                  body: `The plan becomes ₹${PLANS.studio.price.toLocaleString('en-IN')} a month. Pro features lock straight away in the demo; in production they stay until the end of the paid month.`,
                  actions: [
                    { label: 'Keep Pro', style: 'cancel' },
                    {
                      label: 'Change plan',
                      style: 'destructive',
                      onPress: () => actions.changePlan('studio'),
                    },
                  ],
                })
              }
            />
          ) : null}
          {sub.status === 'cancelling' ? (
            <Button
              testID="resume"
              label="Keep my subscription"
              onPress={actions.resumeSubscription}
            />
          ) : null}
          {sub.status === 'active' || sub.status === 'trial' ? (
            <Button
              testID="cancel-sub"
              label={sub.status === 'trial' ? 'Cancel trial' : 'Cancel subscription'}
              variant="danger"
              onPress={() =>
                showDialog({
                  title: `Cancel ${sub.plan}?`,
                  body: `Access continues until ${fmtDate(
                    (sub.status === 'trial' ? sub.trialEndsAt : sub.renewsAt) ?? now,
                  )}. You will not be charged again.`,
                  actions: [
                    { label: 'Keep plan', style: 'cancel' },
                    { label: 'Cancel', style: 'destructive', onPress: actions.cancelSubscription },
                  ],
                })
              }
            />
          ) : null}
        </View>
        <Pressable
          testID="see-pro"
          onPress={goToPro}
          hitSlop={6}
          style={{ marginTop: space.md, alignSelf: 'flex-start' }}
        >
          <Text style={{ color: colors.proText, fontWeight: '800', fontSize: 15 }}>
            {pro ? 'What’s in your Studio Pro plan ›' : 'See what Studio Pro adds ›'}
          </Text>
        </Pressable>
      </Card>

      <SectionHeader title="Collavue Guide" />
      <Card testID="account-guide" onPress={() => router.push('/guide' as Href)}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <GuideOrb size={28} />
          <View style={{ flex: 1 }}>
            <Text style={[type.body, { fontWeight: '700' }]}>Ask, get briefs, draft replies</Text>
            <Text style={type.small}>
              {ARTICLES.length} guide notes · updated {fmtDate(Date.parse(KNOWLEDGE_UPDATED))}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.text} />
        </View>
        <Pressable
          testID="guide-drive"
          accessibilityRole="link"
          onPress={() => void Linking.openURL(KNOWLEDGE_FOLDER.url)}
          hitSlop={6}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: space.md }}
        >
          <Ionicons name="logo-google" size={14} color={colors.google} />
          <Text style={{ color: colors.primary, fontWeight: '700', fontSize: 13.5, flex: 1 }}>
            Training notes: {KNOWLEDGE_FOLDER.name}
          </Text>
          <Ionicons name="open-outline" size={14} color={colors.primary} />
        </Pressable>
        <View style={{ flexDirection: 'row', gap: 8, marginTop: space.md }}>
          <Pressable
            testID="account-guide-learned"
            accessibilityRole="button"
            onPress={() => router.push('/guide/learned' as Href)}
            style={({ pressed }) => [acc.mini, pressed && { opacity: 0.75 }]}
          >
            <Ionicons name="school-outline" size={16} color={colors.primaryText} />
            <Text style={acc.miniText} numberOfLines={1}>
              {learnedCount(learningOf(state))
                ? `Learned ${learnedCount(learningOf(state))} things`
                : 'Teach Guide'}
            </Text>
          </Pressable>
          <Pressable
            testID="account-auto-replies"
            accessibilityRole="button"
            onPress={() => router.push('/auto-replies' as Href)}
            style={({ pressed }) => [acc.mini, pressed && { opacity: 0.75 }]}
          >
            <Ionicons name="flash-outline" size={16} color={colors.primaryText} />
            <Text style={acc.miniText} numberOfLines={1}>
              Auto-replies {autoRepliesOf(state).on ? 'on' : 'off'}
            </Text>
          </Pressable>
        </View>
      </Card>

      <SectionHeader title="Customer loyalty" />
      <Card testID="account-loyalty" onPress={() => router.push('/loyalty' as Href)}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Ionicons name="gift-outline" size={24} color={colors.accent} />
          <View style={{ flex: 1 }}>
            <Text style={[type.body, { fontWeight: '700' }]}>
              {TYPE_INFO[state.loyalty.program.type].title} ·{' '}
              {state.loyalty.program.status === 'live' ? 'Live' : 'Paused'}
            </Text>
            <Text style={type.small}>
              {earnRule(state.loyalty.program)} · {loyaltyStats(state.loyalty).members} members
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.text} />
        </View>
      </Card>

      <SectionHeader title="Connected channels" />
      <Card onPress={() => router.push('/channels' as Href)} testID="channels-card">
        <ChannelSummary
          icon={<ChannelIcon channel="whatsapp" size={24} />}
          title="WhatsApp Business"
          address={whatsapp.address}
          connected={whatsapp.status === 'connected'}
          lastSync={
            whatsapp.lastSyncAt
              ? `${fmtDay(whatsapp.lastSyncAt)}, ${fmtTime(whatsapp.lastSyncAt)}`
              : undefined
          }
        />
        <Divider style={{ marginVertical: space.md }} />
        <ChannelSummary
          icon={<Ionicons name="logo-google" size={22} color={colors.google} />}
          title="PR mailbox"
          address={email.address}
          connected={email.status === 'connected'}
          lastSync={
            email.lastSyncAt
              ? `${fmtDay(email.lastSyncAt)}, ${fmtTime(email.lastSyncAt)}`
              : undefined
          }
        />
      </Card>

      <SectionHeader
        title="Demo controls"
        action={<Pill label="Presenter" tone="accent" icon="easel-outline" />}
      />
      <Card>
        <Text style={[type.small, { marginBottom: space.md }]}>
          Fictional accounts and simulated delivery. {unreadCount(state)} unread in Inbox.
        </Text>
        <View style={{ gap: 10 }}>
          <Button
            testID="sim-whatsapp"
            label="Simulate incoming WhatsApp"
            icon="logo-whatsapp"
            variant="secondary"
            onPress={() => simulate('whatsapp')}
          />
          <Button
            testID="sim-email"
            label="Simulate incoming email"
            icon="mail-outline"
            variant="secondary"
            onPress={() => simulate('email')}
          />
        </View>
        <View style={{ marginTop: space.md }}>
          <ToggleRow
            testID="fail-next"
            label="Make the next reply fail"
            description="Shows the failed state and Retry without duplicating the reply"
            icon="warning-outline"
            value={state.demo.failNextReply}
            onChange={actions.setFailNextReply}
          />
          <ToggleRow
            testID="pro-toggle"
            label="Studio Pro features"
            description="Switches plan without checkout, to show Pro and then the locked view"
            icon="diamond-outline"
            value={pro}
            onChange={(v) => actions.changePlan(v ? 'pro' : 'studio')}
          />
        </View>
        <View style={[s.clockRow]}>
          <View style={{ flex: 1 }}>
            <Text style={type.body}>Demo date</Text>
            <Text style={[type.h3]}>
              {fmtDay(now)} {new Date(now).getFullYear()}
            </Text>
          </View>
          <Button
            testID="next-day"
            label="Next day"
            icon="play-forward-outline"
            small
            variant="ghost"
            onPress={actions.advanceDay}
          />
        </View>
        <Button
          testID="reset-demo"
          label="Reset demo"
          icon="refresh"
          variant="danger"
          style={{ marginTop: space.md }}
          onPress={() =>
            showDialog({
              title: 'Reset the demo?',
              body: 'Restores June Street Café to the start of the walkthrough. Changes made during this demo are removed.',
              actions: [
                { label: 'Not now', style: 'cancel' },
                {
                  label: 'Reset',
                  style: 'destructive',
                  onPress: () => {
                    actions.reset();
                    router.navigate('/');
                  },
                },
              ],
            })
          }
        />
      </Card>
      <Text style={[type.tiny, { textAlign: 'center', marginTop: space.lg }]}>
        Collavue demo for BrainADZ · v1.0
      </Text>
    </Screen>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 }}>
      <Text style={[type.body, { color: colors.textMuted }]}>{label}</Text>
      <Text style={[type.body, { fontWeight: '700' }]}>{value}</Text>
    </View>
  );
}

function ChannelSummary({
  icon,
  title,
  address,
  connected,
  lastSync,
}: {
  icon: React.ReactNode;
  title: string;
  address: string;
  connected: boolean;
  lastSync?: string;
}) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <View style={{ width: 28, alignItems: 'center' }}>{icon}</View>
      <View style={{ flex: 1 }}>
        <Text style={[type.body, { fontWeight: '700' }]}>{title}</Text>
        <Text style={type.small}>{address}</Text>
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 8,
            marginTop: 4,
            flexWrap: 'wrap',
          }}
        >
          <Pill
            label={connected ? 'Connected' : 'Disconnected'}
            tone={connected ? 'green' : 'red'}
          />
          {connected && lastSync ? <Text style={type.tiny}>Last sync {lastSync}</Text> : null}
        </View>
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.text} />
    </View>
  );
}

const acc = StyleSheet.create({
  mini: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.primarySoft,
    borderRadius: radius.pill,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  miniText: { color: colors.primaryText, fontWeight: '800', fontSize: 13.5, flexShrink: 1 },
});

const s = StyleSheet.create({
  wsIcon: {
    width: 52,
    height: 52,
    borderRadius: radius.md,
    backgroundColor: colors.successSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  clockRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surfaceAlt,
    borderRadius: radius.md,
    padding: 14,
  },
});
