// Record a bill at the counter: find the customer by mobile number (or enrol them),
// redeem a reward or cashback if they want, and show what the bill earns.
import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';

import { BackRow, Screen } from '../../../components/chrome';
import { rewardIcon } from '../../../components/loyalty';
import {
  Avatar,
  Button,
  Card,
  Chip,
  Field,
  Notice,
  Title,
  ToggleRow,
} from '../../../components/ui';
import { groupIndian, parseAmount } from '../../../lib/format';
import {
  affordable,
  balanceOf,
  earnFor,
  findCustomerByPhone,
  formatBalance,
  maxCreditFor,
  minBill,
  rewardLabel,
  usesPoints,
  welcomeBonus,
} from '../../../store/loyalty';
import { useStore } from '../../../store/store';
import { colors, radius, space, type } from '../../../theme';

export default function RecordBill() {
  const params = useLocalSearchParams<{ phone?: string }>();
  const { state, actions } = useStore();
  const program = state.loyalty.program;
  const [phone, setPhone] = useState((params.phone ?? '').replace(/\D/g, '').slice(-10));
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [rewardId, setRewardId] = useState<string | undefined>();
  const [useCredit, setUseCredit] = useState(false);

  const digits = phone.replace(/\D/g, '');
  const complete = digits.length === 10;
  const customer = complete ? findCustomerByPhone(state.loyalty, digits) : undefined;
  const bill = parseAmount(amount);
  const options = customer ? affordable(program, customer.balance) : [];
  const credit =
    customer && program.type === 'cashback' ? maxCreditFor(program, customer, bill) : 0;
  const reward = options.find((r) => r.id === rewardId);
  const paid = useCredit ? bill - credit : bill;
  const earns = earnFor(program, paid);
  const ready = complete && bill > 0 && (!!customer || name.trim().length > 1);

  function save() {
    if (!ready) return;
    const result = actions.recordBill({
      phone: digits,
      name,
      bill,
      rewardId: reward?.id,
      credit: useCredit ? credit : undefined,
    });
    router.replace(`/loyalty/customer/${result.customerId}` as Href);
  }

  return (
    <Screen
      tab="index"
      footer={
        <Button
          testID="save-bill"
          label={bill ? `Save ₹${groupIndian(bill)} bill` : 'Save bill'}
          disabled={!ready}
          onPress={save}
        />
      }
    >
      <BackRow
        label="Customer loyalty"
        icon={<Ionicons name="gift-outline" size={18} color={colors.text} />}
      />
      <Title>Record a bill</Title>

      <Field
        testID="bill-phone"
        label="Customer’s mobile number"
        prefix="+91"
        keyboardType="phone-pad"
        value={phone}
        onChangeText={(v) => {
          setPhone(v.replace(/\D/g, '').slice(0, 10));
          setRewardId(undefined);
          setUseCredit(false);
        }}
        placeholder="98xxx xxxxx"
        right={
          customer ? <Ionicons name="checkmark-circle" size={20} color={colors.greenText} /> : null
        }
      />

      {complete && customer ? (
        <Card
          testID="bill-customer"
          style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: space.md }}
        >
          <Avatar name={customer.name} size={46} />
          <View style={{ flex: 1 }}>
            <Text style={type.h3}>{customer.name}</Text>
            <Text style={type.small}>
              {customer.visits} visits · balance{' '}
              {formatBalance(program, balanceOf(program, customer))}
            </Text>
          </View>
        </Card>
      ) : null}

      {complete && !customer ? (
        <>
          <Notice
            icon="person-add-outline"
            title="New member"
            body={
              welcomeBonus(program)
                ? `They join the program and get ${groupIndian(welcomeBonus(program))} welcome points.`
                : 'They join the program with this bill.'
            }
          />
          <Field
            testID="bill-name"
            label="Customer name"
            value={name}
            onChangeText={setName}
            placeholder="Full name"
          />
        </>
      ) : null}

      <Field
        testID="bill-amount"
        label="Bill amount"
        prefix="₹"
        keyboardType="number-pad"
        value={amount}
        onChangeText={(v) => setAmount(v.replace(/[^\d]/g, ''))}
        placeholder="0"
      />

      {usesPoints(program) && options.length ? (
        <View style={{ marginBottom: space.md }}>
          <Text style={[type.label, { marginBottom: 8 }]}>Redeem a reward</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 8 }}>
            <Chip
              label="None"
              tone="green"
              active={!rewardId}
              onPress={() => setRewardId(undefined)}
            />
            {options.map((r) => (
              <Chip
                key={r.id}
                label={`${rewardLabel(r)} · ${groupIndian(r.cost)}`}
                tone="green"
                active={rewardId === r.id}
                icon={
                  <Ionicons
                    name={rewardIcon(r.kind)}
                    size={15}
                    color={rewardId === r.id ? colors.white : colors.text}
                  />
                }
                onPress={() => setRewardId(r.id)}
              />
            ))}
          </View>
        </View>
      ) : null}

      {program.type === 'cashback' && customer && credit > 0 && bill > 0 ? (
        <ToggleRow
          testID="use-credit"
          label={`Use ₹${groupIndian(credit)} cashback`}
          description={`Wallet ₹${groupIndian(customer.wallet)} · up to ${program.cashback.maxRedeemPercent}% of this bill`}
          icon="wallet-outline"
          value={useCredit}
          onChange={setUseCredit}
        />
      ) : null}

      {bill > 0 ? (
        <View
          style={{
            backgroundColor: earns ? colors.greenSoft : colors.surfaceAlt,
            borderRadius: radius.lg,
            padding: space.lg,
          }}
        >
          {useCredit && credit ? (
            <Text style={type.small}>
              Customer pays ₹{groupIndian(paid)} after ₹{groupIndian(credit)} cashback
            </Text>
          ) : null}
          {reward ? (
            <Text style={type.small}>
              Redeeming {rewardLabel(reward)} ({groupIndian(reward.cost)} points)
            </Text>
          ) : null}
          <Text
            testID="bill-earns"
            style={{
              fontSize: 22,
              fontWeight: '800',
              color: earns ? colors.green : colors.textMuted,
            }}
          >
            {earns
              ? `This bill earns ${formatBalance(program, earns)}`
              : `Below the ₹${groupIndian(minBill(program))} minimum, so it earns nothing`}
          </Text>
          {customer ? (
            <Text style={type.small}>
              New balance{' '}
              {formatBalance(
                program,
                usesPoints(program)
                  ? customer.balance - (reward?.cost ?? 0) + earns
                  : customer.wallet - (useCredit ? credit : 0) + earns,
              )}
            </Text>
          ) : null}
        </View>
      ) : null}
    </Screen>
  );
}
