// One loyalty member: balance, progress to the next reward, redeem, and history.
import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { BackRow, Screen } from '../../../../components/chrome';
import { rewardIcon, TierPill } from '../../../../components/loyalty';
import { useIsPro } from '../../../../components/pro';
import {
  Avatar,
  Button,
  EmptyState,
  OptionSheet,
  ProgressBar,
  SectionHeader,
} from '../../../../components/ui';
import { fmtDate, fmtListTime, fmtShort, groupIndian } from '../../../../lib/format';
import {
  affordable,
  balanceOf,
  formatAmount,
  formatBalance,
  nextReward,
  nextTierFor,
  rewardLabel,
  tierFor,
  usesPoints,
} from '../../../../store/loyalty';
import { useNow, useStore } from '../../../../store/store';
import { colors, radius, space, type } from '../../../../theme';

export default function LoyaltyCustomer() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { state, actions } = useStore();
  const now = useNow();
  const [picker, setPicker] = useState(false);
  const showTiers = useIsPro() && state.loyalty.pro.tiers;
  const program = state.loyalty.program;
  const c = state.loyalty.customers.find((x) => x.id === id);

  if (!c) {
    return (
      <Screen tab="index">
        <BackRow />
        <EmptyState icon="person-outline" title="Customer not found" />
      </Screen>
    );
  }

  const history = state.loyalty.txns.filter((t) => t.customerId === c.id);
  const next = nextReward(program, c.balance);
  const can = affordable(program, c.balance);
  const live = program.status === 'live';
  const tier = showTiers ? tierFor(c.totalSpend) : undefined;
  const nextTier = showTiers ? nextTierFor(c.totalSpend) : undefined;

  return (
    <Screen tab="index">
      <BackRow
        label="Customers"
        icon={<Ionicons name="people-outline" size={18} color={colors.text} />}
      />
      <View
        style={{ flexDirection: 'row', alignItems: 'center', gap: 14, marginVertical: space.md }}
      >
        <Avatar name={c.name} size={72} />
        <View style={{ flex: 1 }}>
          <Text style={[type.title, { fontSize: 26, marginBottom: 0 }]}>{c.name}</Text>
          <Text style={type.small}>{c.phone}</Text>
          <Text style={type.small}>
            Member since {fmtDate(c.joinedAt)}
            {c.birthday
              ? ` · Birthday ${fmtShort(new Date(2026, c.birthday.month, c.birthday.day).getTime())}`
              : ''}
          </Text>
          {tier ? (
            <View style={{ marginTop: 4 }} testID="customer-tier">
              <TierPill tier={tier} />
            </View>
          ) : null}
        </View>
      </View>

      <View style={s.balance} testID="customer-balance">
        <Text style={type.h3}>{usesPoints(program) ? 'Points balance' : 'Cashback wallet'}</Text>
        <Text style={s.big}>{formatBalance(program, balanceOf(program, c))}</Text>
        {usesPoints(program) && next ? (
          <>
            <ProgressBar value={c.balance} max={next.cost} />
            <Text style={[type.small, { marginTop: 6 }]}>
              {groupIndian(next.cost - c.balance)} points to {rewardLabel(next)}
            </Text>
          </>
        ) : null}
        {usesPoints(program) && can.length ? (
          <Text
            style={[type.small, { marginTop: 6, color: colors.successText, fontWeight: '700' }]}
          >
            Can redeem: {can.map((r) => rewardLabel(r)).join(', ')}
          </Text>
        ) : null}
        {!usesPoints(program) ? (
          <Text style={type.small}>
            Usable on bills once it reaches ₹{groupIndian(program.cashback.minRedeem)}
          </Text>
        ) : null}
      </View>

      {nextTier ? (
        <Text style={[type.small, { marginTop: space.sm }]} testID="next-tier">
          ₹{groupIndian(nextTier.min - c.totalSpend)} more to {nextTier.name} · {nextTier.perk}
        </Text>
      ) : null}

      <View style={s.stats}>
        <Stat value={groupIndian(c.visits)} label="visits" />
        <Stat value={`₹${groupIndian(c.totalSpend)}`} label="spent" />
        <Stat value={fmtListTime(c.lastVisitAt, now)} label="last visit" />
      </View>

      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Button
          testID="customer-bill"
          label="Record a bill"
          icon="receipt-outline"
          style={{ flex: 1 }}
          disabled={!live}
          onPress={() => router.push({ pathname: '/loyalty/bill', params: { phone: c.phone } })}
        />
        {usesPoints(program) ? (
          <Button
            testID="redeem-reward"
            label="Redeem"
            icon="gift-outline"
            variant="secondary"
            style={{ flex: 1 }}
            disabled={!can.length}
            onPress={() => setPicker(true)}
          />
        ) : null}
      </View>

      <SectionHeader title="History" />
      {history.map((t) => {
        const minus = t.kind === 'redeem';
        return (
          <View key={t.id} style={s.row}>
            <Ionicons
              name={
                minus ? 'gift-outline' : t.kind === 'bonus' ? 'sparkles-outline' : 'receipt-outline'
              }
              size={20}
              color={minus ? colors.accent : colors.successText}
            />
            <View style={{ flex: 1, marginLeft: 12 }}>
              <Text style={[type.body, { fontWeight: '600' }]}>{t.note}</Text>
              <Text style={type.tiny}>{fmtListTime(t.at, now)}</Text>
            </View>
            <Text
              style={{ fontWeight: '800', color: minus ? colors.accentText : colors.successText }}
            >
              {minus ? '−' : '+'}
              {formatAmount(t.unit, t.amount)}
            </Text>
          </View>
        );
      })}

      <OptionSheet
        visible={picker}
        title={`Redeem for ${c.name}`}
        options={can.map((r) => ({
          value: r.id,
          label: rewardLabel(r),
          description: `${groupIndian(r.cost)} points`,
          left: <Ionicons name={rewardIcon(r.kind)} size={22} color={colors.accent} />,
        }))}
        onSelect={(rid) => actions.redeemReward(c.id, rid)}
        onClose={() => setPicker(false)}
      />
    </Screen>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <View style={s.stat}>
      <Text style={{ fontSize: 18, fontWeight: '800', color: colors.text }} numberOfLines={1}>
        {value}
      </Text>
      <Text style={type.small}>{label}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  balance: { backgroundColor: colors.successSoft, borderRadius: radius.lg, padding: space.lg },
  big: {
    fontSize: 40,
    fontWeight: '800',
    color: colors.primary,
    letterSpacing: -1,
    marginVertical: 4,
  },
  stats: { flexDirection: 'row', gap: 10, marginVertical: space.md },
  stat: {
    flex: 1,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: 12,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.borderStrong,
  },
});
