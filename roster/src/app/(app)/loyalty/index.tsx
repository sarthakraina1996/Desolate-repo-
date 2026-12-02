// Customer loyalty home: the program, its numbers, reward levels, customers and recent activity.
import Ionicons from '@expo/vector-icons/Ionicons';
import { router, type Href } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { BackRow, Screen } from '../../../components/chrome';
import { rewardIcon, TypeIcon } from '../../../components/loyalty';
import {
  Avatar,
  Button,
  Card,
  Notice,
  Pill,
  SectionHeader,
  Title,
  ToggleRow,
} from '../../../components/ui';
import { compactIndian, fmtListTime, groupIndian } from '../../../lib/format';
import {
  balanceOf,
  earnRule,
  expiryMonths,
  formatAmount,
  formatBalance,
  loyaltyStats,
  minBill,
  rewardLabel,
  sortedRewards,
  TYPE_INFO,
  usesPoints,
} from '../../../store/loyalty';
import { useNow, useStore } from '../../../store/store';
import { colors, radius, space, type } from '../../../theme';

export default function LoyaltyHome() {
  const { state, actions } = useStore();
  const now = useNow();
  const { program, customers, txns } = state.loyalty;
  const stats = loyaltyStats(state.loyalty);
  const live = program.status === 'live';
  const recent = [...customers].sort((a, b) => b.lastVisitAt - a.lastVisitAt).slice(0, 4);
  const byId = new Map(customers.map((c) => [c.id, c]));

  const tiles = [
    { value: groupIndian(stats.members), label: 'members' },
    {
      value: usesPoints(program) ? compactIndian(stats.issued) : `₹${compactIndian(stats.issued)}`,
      label: usesPoints(program) ? 'points issued' : 'cashback given',
    },
    { value: groupIndian(stats.redemptions), label: 'rewards redeemed' },
    { value: `${stats.repeatRate}%`, label: 'came back again' },
  ];

  return (
    <Screen tab="index">
      <BackRow />
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Title style={{ marginBottom: 6 }}>Customer loyalty</Title>
        <Pill
          label={live ? 'Live' : 'Paused'}
          tone={live ? 'green' : 'grey'}
          icon={live ? 'radio-button-on' : 'pause'}
        />
      </View>

      <Card testID="loyalty-program">
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <TypeIcon type={program.type} active size={50} />
          <View style={{ flex: 1 }}>
            <Text style={type.h2}>{TYPE_INFO[program.type].title}</Text>
            <Text style={[type.body, { color: colors.textMuted }]}>{earnRule(program)}</Text>
          </View>
        </View>
        <Text style={[type.small, { marginTop: 8 }]}>
          Minimum bill ₹{groupIndian(minBill(program))} ·{' '}
          {expiryMonths(program)
            ? `expires after ${expiryMonths(program)} months`
            : 'never expires'}
        </Text>
        <Button
          testID="edit-loyalty"
          label="Edit program"
          icon="create-outline"
          variant="secondary"
          small
          style={{ alignSelf: 'flex-start', marginTop: space.md }}
          onPress={() => router.push('/loyalty/edit/types' as Href)}
        />
      </Card>

      <Button
        testID="record-bill"
        label="Record a bill"
        icon="receipt-outline"
        disabled={!live}
        style={{ marginTop: space.md }}
        onPress={() => router.push('/loyalty/bill' as Href)}
      />
      {!live ? (
        <Text style={[type.small, { marginTop: 6 }]}>
          The program is paused, so bills don’t earn anything.
        </Text>
      ) : null}

      <View style={s.grid}>
        {tiles.map((t) => (
          <View key={t.label} style={s.tile}>
            <Text style={s.tileValue}>{t.value}</Text>
            <Text style={type.small}>{t.label}</Text>
          </View>
        ))}
      </View>
      {stats.ready ? (
        <Notice
          tone="green"
          icon="gift-outline"
          title={`${stats.ready} ${stats.ready === 1 ? 'customer has' : 'customers have'} enough to redeem`}
          body="Remind them on their next visit, or with a WhatsApp nudge."
        />
      ) : null}

      {usesPoints(program) ? (
        <>
          <SectionHeader title="Reward levels" />
          {sortedRewards(program).map((r) => {
            const can = customers.filter((c) => c.balance >= r.cost).length;
            return (
              <View key={r.id} style={s.reward}>
                <View style={s.rewardIcon}>
                  <Ionicons name={rewardIcon(r.kind)} size={20} color={colors.saffron} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={type.h3}>{rewardLabel(r)}</Text>
                  <Text style={type.small}>{can} can redeem now</Text>
                </View>
                <Text style={[type.body, { fontWeight: '800', color: colors.green }]}>
                  {groupIndian(r.cost)} pts
                </Text>
              </View>
            );
          })}
        </>
      ) : null}

      <SectionHeader
        title="Customers"
        action={
          <Pressable
            testID="all-customers"
            onPress={() => router.push('/loyalty/customers' as Href)}
            hitSlop={8}
          >
            <Text style={s.link}>See all {customers.length}</Text>
          </Pressable>
        }
      />
      {recent.map((c) => (
        <Pressable
          key={c.id}
          testID={`recent-${c.id}`}
          onPress={() => router.push(`/loyalty/customer/${c.id}` as Href)}
          style={({ pressed }) => [s.row, pressed && { backgroundColor: colors.surfaceAlt }]}
        >
          <Avatar name={c.name} size={42} />
          <View style={{ flex: 1, marginLeft: 12 }}>
            <Text style={type.h3}>{c.name}</Text>
            <Text style={type.small}>
              {c.visits} visits · last {fmtListTime(c.lastVisitAt, now)}
            </Text>
          </View>
          <Text style={[type.body, { fontWeight: '800' }]}>
            {formatBalance(program, balanceOf(program, c))}
          </Text>
        </Pressable>
      ))}

      <SectionHeader title="Recent activity" />
      {txns.slice(0, 6).map((t) => {
        const c = byId.get(t.customerId);
        const minus = t.kind === 'redeem';
        return (
          <View key={t.id} style={s.row}>
            <Ionicons
              name={
                minus ? 'gift-outline' : t.kind === 'bonus' ? 'sparkles-outline' : 'receipt-outline'
              }
              size={20}
              color={minus ? colors.saffron : colors.greenText}
            />
            <View style={{ flex: 1, marginLeft: 12 }}>
              <Text style={[type.body, { fontWeight: '600' }]} numberOfLines={1}>
                {c?.name ?? 'Customer'} · {t.note}
              </Text>
              <Text style={type.tiny}>{fmtListTime(t.at, now)}</Text>
            </View>
            <Text
              style={{ fontWeight: '800', color: minus ? colors.saffronText : colors.greenText }}
            >
              {minus ? '−' : '+'}
              {formatAmount(t.unit, t.amount)}
            </Text>
          </View>
        );
      })}

      <View style={{ marginTop: space.lg }}>
        <ToggleRow
          testID="loyalty-live"
          label={live ? 'Program is live' : 'Program is paused'}
          description="Pausing stops new earning. Balances and rewards stay."
          icon="power-outline"
          value={live}
          onChange={(v) => actions.setLoyaltyStatus(v ? 'live' : 'paused')}
        />
      </View>
    </Screen>
  );
}

const s = StyleSheet.create({
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginTop: space.lg,
    marginBottom: space.md,
  },
  tile: {
    flexBasis: '47%',
    flexGrow: 1,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    padding: 14,
  },
  tileValue: { fontSize: 28, fontWeight: '800', color: colors.green, letterSpacing: -0.6 },
  reward: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.borderStrong,
  },
  rewardIcon: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: colors.saffronSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.borderStrong,
  },
  link: { color: colors.green, fontWeight: '700', fontSize: 15 },
});
