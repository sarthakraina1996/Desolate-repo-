// Loyalty Pro (Studio Pro): tiers, birthday offers, win-back messages and Google review requests.
import Ionicons from '@expo/vector-icons/Ionicons';
import { router, type Href } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { BackRow, Screen } from '../../../components/chrome';
import { TierPill } from '../../../components/loyalty';
import { goToPro, ProBadge, ProLock, useIsPro } from '../../../components/pro';
import { TourSpot } from '../../../components/tour';
import {
  Avatar,
  Button,
  Chip,
  Notice,
  SectionHeader,
  Title,
  ToggleRow,
  type IconName,
} from '../../../components/ui';
import { DAY_MS, fmtDay, fmtListTime, fmtShort, groupIndian } from '../../../lib/format';
import {
  lapsedCustomers,
  nextTierFor,
  sortedRewards,
  TIERS,
  tierFor,
  upcomingBirthdays,
} from '../../../store/loyalty';
import { useNow, useStore } from '../../../store/store';
import type { LoyaltySend } from '../../../store/types';
import { colors, radius, space, type } from '../../../theme';

const WINBACK_OFFERS = ['₹100 off your next bill', 'Free butter cookie', 'Double points this week'];
const WINBACK_DAYS = [21, 30, 45, 60];

const SEND_ICON: Record<LoyaltySend['kind'], IconName> = {
  birthday: 'gift-outline',
  winback: 'heart-outline',
  review: 'star-outline',
};

const PREVIEW: { icon: IconName; title: string; body: string }[] = [
  {
    icon: 'medal-outline',
    title: 'Silver, Gold and Platinum tiers',
    body: 'By lifetime spend. Gold earns 1.25× points, Platinum 1.5×.',
  },
  {
    icon: 'gift-outline',
    title: 'Birthday offers',
    body: 'A treat on WhatsApp three days before each customer’s birthday.',
  },
  {
    icon: 'heart-outline',
    title: 'Win back lapsed customers',
    body: 'An offer to everyone who hasn’t visited for 30 days, and who came back.',
  },
  {
    icon: 'star-outline',
    title: 'Google review requests',
    body: 'Ask happy customers for a review after a good-sized bill.',
  },
];

export default function LoyaltyProScreen() {
  const { state, actions } = useStore();
  const now = useNow();
  const pro = useIsPro();
  const { customers, program, sends, txns } = state.loyalty;
  const settings = state.loyalty.pro;

  const header = (
    <>
      <BackRow
        label="Customer loyalty"
        icon={<Ionicons name="gift-outline" size={18} color={colors.text} />}
      />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Title style={{ marginBottom: 4 }}>Loyalty Pro</Title>
        <ProBadge />
      </View>
      <Text style={[type.body, { color: colors.textMuted, marginBottom: space.md }]}>
        Keep your best customers coming back, automatically.
      </Text>
    </>
  );

  if (!pro) {
    return (
      <Screen
        tab="index"
        footer={
          <Button
            testID="loyalty-pro-upgrade"
            label="See Studio Pro"
            icon="diamond-outline"
            variant="pro"
            onPress={goToPro}
          />
        }
      >
        {header}
        <ProLock
          testID="locked-loyalty-pro"
          icon="diamond-outline"
          title="Loyalty Pro comes with Studio Pro"
          body="Upgrade the workspace to turn these on for your customers."
        />
        {PREVIEW.map((p) => (
          <View key={p.title} style={s.preview}>
            <View style={s.previewIcon}>
              <Ionicons name={p.icon} size={20} color={colors.proText} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={type.h3}>{p.title}</Text>
              <Text style={type.small}>{p.body}</Text>
            </View>
          </View>
        ))}
      </Screen>
    );
  }

  // Tiers
  const tierCounts = TIERS.map((t) => ({
    tier: t,
    count: customers.filter((c) => tierFor(c.totalSpend)?.id === t.id).length,
  }));
  const close = customers
    .map((c) => ({ c, next: nextTierFor(c.totalSpend) }))
    .filter((x) => x.next && x.next.min - x.c.totalSpend <= 1500)
    .sort((a, b) => a.next!.min - a.c.totalSpend - (b.next!.min - b.c.totalSpend))
    .slice(0, 2);

  // Birthdays
  const birthdays = upcomingBirthdays(customers, now, 7);
  const rewards = sortedRewards(program);
  const birthdayReward =
    rewards.find((r) => r.id === settings.birthday.rewardId) ?? rewards[0] ?? undefined;
  const recent = (kind: LoyaltySend['kind'], ids: string[]) =>
    sends.find(
      (x) =>
        x.kind === kind && now - x.at < 7 * DAY_MS && ids.every((id) => x.customerIds.includes(id)),
    );
  const birthdayIds = birthdays.map((b) => b.customer.id);
  const birthdaySent = birthdayIds.length ? recent('birthday', birthdayIds) : undefined;

  // Win-back
  const lapsed = lapsedCustomers(customers, now, settings.winback.days);
  const lapsedIds = lapsed.map((c) => c.id);
  const winbackSent = lapsedIds.length ? recent('winback', lapsedIds) : undefined;
  const winbackSends = sends.filter((x) => x.kind === 'winback');
  const cameBack = new Set<string>();
  let cameBackSales = 0;
  for (const send of winbackSends) {
    for (const t of txns) {
      if (t.kind === 'earn' && t.at > send.at && send.customerIds.includes(t.customerId)) {
        if (!cameBack.has(t.customerId)) cameBack.add(t.customerId);
        cameBackSales += t.bill ?? 0;
      }
    }
  }
  const winbackTargets = new Set(winbackSends.flatMap((x) => x.customerIds));

  // Reviews
  const reviewCount = sends.filter((x) => x.kind === 'review').length;

  return (
    <Screen tab="index">
      {header}

      {/* Tiers */}
      <TourSpot id="tiers">
        <SectionHeader title="Membership tiers" />
        <ToggleRow
          testID="tiers-toggle"
          icon="medal-outline"
          label="Tiers by lifetime spend"
          description="Higher tiers earn more points on every bill"
          value={settings.tiers}
          onChange={(v) => actions.setLoyaltyPro((p) => ({ ...p, tiers: v }))}
        />
        {tierCounts.map(({ tier, count }) => (
          <View key={tier.id} style={s.row}>
            <View style={{ width: 86 }}>
              <TierPill tier={tier} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[type.body, { fontWeight: '700' }]}>From ₹{groupIndian(tier.min)}</Text>
              <Text style={type.small}>{tier.perk}</Text>
            </View>
            <Text style={[type.body, { fontWeight: '800' }]} testID={`tier-count-${tier.id}`}>
              {count}
            </Text>
          </View>
        ))}
        {close.length ? (
          <Text style={[type.small, { marginTop: space.sm }]}>
            Close to the next tier:{' '}
            {close
              .map(
                (x) =>
                  `${x.c.name} (₹${groupIndian(x.next!.min - x.c.totalSpend)} to ${x.next!.name})`,
              )
              .join(', ')}
          </Text>
        ) : null}
      </TourSpot>

      {/* Birthdays */}
      <SectionHeader title="Birthday offers" />
      <ToggleRow
        testID="birthday-toggle"
        icon="gift-outline"
        label="Send a birthday offer"
        description={`${birthdayReward?.title ?? 'A treat'} on WhatsApp, 3 days before`}
        value={settings.birthday.on}
        onChange={(v) =>
          actions.setLoyaltyPro((p) => ({ ...p, birthday: { ...p.birthday, on: v } }))
        }
      />
      {rewards.length > 1 ? (
        <View style={s.chips}>
          {rewards.map((r) => (
            <Chip
              key={r.id}
              label={r.title}
              tone="green"
              active={birthdayReward?.id === r.id}
              onPress={() =>
                actions.setLoyaltyPro((p) => ({
                  ...p,
                  birthday: { ...p.birthday, rewardId: r.id },
                }))
              }
            />
          ))}
        </View>
      ) : null}
      <Text style={[type.label, { marginBottom: 4 }]}>Next 7 days</Text>
      {birthdays.length === 0 ? (
        <Text style={type.small}>No birthdays this week.</Text>
      ) : (
        birthdays.map(({ customer, at, inDays }) => {
          const tier = settings.tiers ? tierFor(customer.totalSpend) : undefined;
          return (
            <Pressable
              key={customer.id}
              testID={`birthday-${customer.id}`}
              onPress={() => router.push(`/loyalty/customer/${customer.id}` as Href)}
              style={s.row}
            >
              <Avatar name={customer.name} size={38} />
              <View style={{ flex: 1, marginLeft: 10 }}>
                <Text style={type.h3}>{customer.name}</Text>
                <Text style={type.small}>
                  {fmtDay(at)} ·{' '}
                  {inDays === 0 ? 'today' : `in ${inDays} ${inDays === 1 ? 'day' : 'days'}`}
                </Text>
              </View>
              {tier ? <TierPill tier={tier} /> : null}
            </Pressable>
          );
        })
      )}
      {birthdays.length ? (
        birthdaySent ? (
          <Text style={s.sent}>
            <Ionicons name="checkmark-done" size={15} color={colors.successText} /> Sent{' '}
            {fmtListTime(birthdaySent.at, now)} on WhatsApp
          </Text>
        ) : (
          <Button
            testID="send-birthday"
            label={`Send now to ${birthdays.length}`}
            icon="logo-whatsapp"
            variant="secondary"
            style={{ marginTop: space.md }}
            disabled={!settings.birthday.on}
            onPress={() =>
              actions.sendLoyaltyMessage(
                'birthday',
                `Birthday offer: ${birthdayReward?.title ?? 'a treat'}`,
                birthdayIds,
              )
            }
          />
        )
      ) : null}

      {/* Win-back */}
      <SectionHeader title="Win back lapsed customers" />
      <ToggleRow
        testID="winback-toggle"
        icon="heart-outline"
        label="Win-back messages"
        description={`When someone hasn’t visited for ${settings.winback.days} days`}
        value={settings.winback.on}
        onChange={(v) => actions.setLoyaltyPro((p) => ({ ...p, winback: { ...p.winback, on: v } }))}
      />
      <View style={s.chips}>
        {WINBACK_DAYS.map((d) => (
          <Chip
            key={d}
            label={`${d} days`}
            tone="green"
            active={settings.winback.days === d}
            onPress={() =>
              actions.setLoyaltyPro((p) => ({ ...p, winback: { ...p.winback, days: d } }))
            }
          />
        ))}
      </View>
      <View style={s.chips}>
        {WINBACK_OFFERS.map((o) => (
          <Chip
            key={o}
            label={o}
            active={settings.winback.offer === o}
            onPress={() =>
              actions.setLoyaltyPro((p) => ({ ...p, winback: { ...p.winback, offer: o } }))
            }
          />
        ))}
      </View>
      {lapsed.length === 0 ? (
        <Text style={type.small}>
          Everyone has visited in the last {settings.winback.days} days.
        </Text>
      ) : (
        lapsed.map((c) => (
          <Pressable
            key={c.id}
            testID={`lapsed-${c.id}`}
            onPress={() => router.push(`/loyalty/customer/${c.id}` as Href)}
            style={s.row}
          >
            <Avatar name={c.name} size={38} />
            <View style={{ flex: 1, marginLeft: 10 }}>
              <Text style={type.h3}>{c.name}</Text>
              <Text style={type.small}>
                Last visit {fmtShort(c.lastVisitAt)} · {Math.floor((now - c.lastVisitAt) / DAY_MS)}{' '}
                days ago
              </Text>
            </View>
            <Text style={[type.small, { fontWeight: '700' }]}>₹{groupIndian(c.totalSpend)}</Text>
          </Pressable>
        ))
      )}
      {lapsed.length ? (
        winbackSent ? (
          <Text style={s.sent}>
            <Ionicons name="checkmark-done" size={15} color={colors.successText} /> “
            {winbackSent.title}” sent {fmtListTime(winbackSent.at, now)}
          </Text>
        ) : (
          <Button
            testID="send-winback"
            label={`Send offer to ${lapsed.length}`}
            icon="logo-whatsapp"
            variant="secondary"
            style={{ marginTop: space.md }}
            disabled={!settings.winback.on}
            onPress={() => actions.sendLoyaltyMessage('winback', settings.winback.offer, lapsedIds)}
          />
        )
      ) : null}
      {winbackTargets.size ? (
        <Notice
          tone={cameBack.size ? 'green' : 'accent'}
          icon={cameBack.size ? 'trending-up-outline' : 'hourglass-outline'}
          title={`${cameBack.size} of ${winbackTargets.size} came back`}
          body={
            cameBack.size
              ? `₹${groupIndian(cameBackSales)} in bills since the offer went out.`
              : 'When one of them records a bill, it shows here.'
          }
        />
      ) : null}

      {/* Reviews */}
      <SectionHeader title="Google reviews" />
      <ToggleRow
        testID="review-toggle"
        icon="star-outline"
        label="Ask for a Google review"
        description={`WhatsApp 2 hours after a bill of ₹${groupIndian(settings.review.minBill)} or more`}
        value={settings.review.on}
        onChange={(v) => actions.setLoyaltyPro((p) => ({ ...p, review: { ...p.review, on: v } }))}
      />
      <Text style={type.small}>
        {reviewCount
          ? `${reviewCount} review ${reviewCount === 1 ? 'request' : 'requests'} sent.`
          : 'No requests sent yet.'}
      </Text>

      {/* History */}
      <SectionHeader title="Messages sent" />
      {sends.length === 0 ? (
        <Text style={type.small}>
          Nothing sent yet. WhatsApp delivery is simulated in the demo.
        </Text>
      ) : (
        sends.slice(0, 8).map((x) => (
          <View key={x.id} style={s.row}>
            <Ionicons name={SEND_ICON[x.kind]} size={20} color={colors.accent} />
            <View style={{ flex: 1, marginLeft: 12 }}>
              <Text style={[type.body, { fontWeight: '600' }]} numberOfLines={1}>
                {x.title}
              </Text>
              <Text style={type.tiny}>
                {x.customerIds.length} {x.customerIds.length === 1 ? 'customer' : 'customers'} ·{' '}
                {fmtListTime(x.at, now)}
              </Text>
            </View>
          </View>
        ))
      )}
    </Screen>
  );
}

const s = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.borderStrong,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 8, marginBottom: space.md },
  sent: { color: colors.successText, fontWeight: '700', marginTop: space.md },
  preview: {
    flexDirection: 'row',
    gap: 12,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.borderStrong,
  },
  previewIcon: {
    width: 38,
    height: 38,
    borderRadius: radius.pill,
    backgroundColor: colors.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
