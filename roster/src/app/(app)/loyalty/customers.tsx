// All loyalty members, searchable by name or mobile number.
import Ionicons from '@expo/vector-icons/Ionicons';
import { router, type Href } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { BackRow, Screen } from '../../../components/chrome';
import { TierPill } from '../../../components/loyalty';
import { useIsPro } from '../../../components/pro';
import { Avatar, Button, EmptyState, Title } from '../../../components/ui';
import { fmtListTime } from '../../../lib/format';
import { affordable, balanceOf, formatBalance, tierFor } from '../../../store/loyalty';
import { useNow, useStore } from '../../../store/store';
import { colors, radius, space, type } from '../../../theme';

export default function LoyaltyCustomers() {
  const { state } = useStore();
  const now = useNow();
  const [q, setQ] = useState('');
  const program = state.loyalty.program;
  const showTiers = useIsPro() && state.loyalty.pro.tiers;
  const query = q.trim().toLowerCase();
  const digits = q.replace(/\D/g, '');
  const list = [...state.loyalty.customers]
    .sort((a, b) => b.lastVisitAt - a.lastVisitAt)
    .filter(
      (c) =>
        !query ||
        c.name.toLowerCase().includes(query) ||
        (digits.length >= 3 && c.phone.replace(/\D/g, '').includes(digits)),
    );

  return (
    <Screen
      tab="index"
      footer={
        <Button
          label="Record a bill"
          icon="receipt-outline"
          disabled={program.status !== 'live'}
          onPress={() => router.push('/loyalty/bill' as Href)}
        />
      }
    >
      <BackRow
        label="Customer loyalty"
        icon={<Ionicons name="gift-outline" size={18} color={colors.text} />}
      />
      <Title>Customers</Title>
      <View style={s.search}>
        <Ionicons name="search-outline" size={20} color={colors.textMuted} />
        <TextInput
          testID="customer-search"
          value={q}
          onChangeText={setQ}
          placeholder="Name or mobile number"
          placeholderTextColor={colors.textMuted}
          style={s.input}
        />
      </View>
      {list.length === 0 ? (
        <EmptyState
          icon="people-outline"
          title="No customers match"
          body="Record a bill to add a new member."
        />
      ) : (
        list.map((c) => {
          const canRedeem = affordable(program, c.balance).length > 0;
          const tier = showTiers ? tierFor(c.totalSpend) : undefined;
          return (
            <Pressable
              key={c.id}
              testID={`lcust-${c.id}`}
              onPress={() => router.push(`/loyalty/customer/${c.id}` as Href)}
              style={({ pressed }) => [s.row, pressed && { backgroundColor: colors.surfaceAlt }]}
            >
              <Avatar name={c.name} size={46} />
              <View style={{ flex: 1, marginLeft: 12 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Text style={[type.h3, { flexShrink: 1 }]} numberOfLines={1}>
                    {c.name}
                  </Text>
                  {tier ? <TierPill tier={tier} /> : null}
                </View>
                <Text style={type.small}>
                  {c.phone} · {c.visits} visits · {fmtListTime(c.lastVisitAt, now)}
                </Text>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Text style={[type.body, { fontWeight: '800' }]}>
                  {formatBalance(program, balanceOf(program, c))}
                </Text>
                {canRedeem ? (
                  <Text style={{ color: colors.successText, fontSize: 12, fontWeight: '700' }}>
                    Can redeem
                  </Text>
                ) : null}
              </View>
            </Pressable>
          );
        })
      )}
    </Screen>
  );
}

const s = StyleSheet.create({
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    backgroundColor: colors.surface,
    marginBottom: space.sm,
  },
  input: { flex: 1, fontSize: 16, paddingVertical: 11, color: colors.text },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.borderStrong,
  },
});
