// Booking agreement with the agency: deal type, deliverable, the agency's quote, gift and deadline
// for one creator in this campaign.
import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { useMemo, useState } from 'react';
import { Text, View } from 'react-native';

import { BackRow, Screen } from '../../../../components/chrome';
import { GuideLink } from '../../../../components/guide';
import {
  Avatar,
  Button,
  EmptyState,
  Field,
  Pill,
  SelectField,
  Title,
} from '../../../../components/ui';
import { DAY_MS, fmtDay, inr, parseAmount, startOfDay } from '../../../../lib/format';
import { agencyOf, campaignById, creatorById } from '../../../../store/selectors';
import { useNow, useStore } from '../../../../store/store';
import { DEAL_LABEL, type DealType } from '../../../../store/types';
import { colors, space, type } from '../../../../theme';

const DELIVERABLES = [
  '1 Instagram reel',
  '1 Instagram reel + 2 stories',
  '3 Instagram stories',
  '1 Instagram post',
  '1 YouTube Short',
  '1 YouTube video',
];

export default function AgreementScreen() {
  const { id, queue, flow } = useLocalSearchParams<{ id: string; queue?: string; flow?: string }>();
  const { state, actions, showToast } = useStore();
  const now = useNow();
  const collab = state.collabs.find((c) => c.id === id);
  const creator = creatorById(state, collab?.creatorId);
  const agency = agencyOf(state, creator);
  const campaign = campaignById(state, collab?.campaignId);

  const [deal, setDeal] = useState<DealType>(collab?.dealType ?? 'paid');
  const [deliverable, setDeliverable] = useState(collab?.deliverable ?? DELIVERABLES[0]);
  const [fee, setFee] = useState(collab?.fee ? `${collab.fee}` : '');
  const [gift, setGift] = useState(collab?.gift?.item ?? 'Winter tasting kit');
  const [giftCost, setGiftCost] = useState(collab?.gift?.cost ? `${collab.gift.cost}` : '750');
  const [deadline, setDeadline] = useState(`${startOfDay(collab?.deadline ?? now)}`);

  const remaining = (queue ?? '').split(',').filter(Boolean);
  const step = remaining.length;

  const dates = useMemo(() => {
    const first = startOfDay(Math.min(now, campaign?.startDate ?? now));
    const last = startOfDay(Math.max((campaign?.endDate ?? now) + 7 * DAY_MS, now + 30 * DAY_MS));
    const out: { value: string; label: string }[] = [];
    for (let t = first; t <= last; t += DAY_MS) out.push({ value: `${t}`, label: fmtDay(t) });
    if (collab && !out.some((o) => o.value === `${startOfDay(collab.deadline)}`)) {
      out.unshift({ value: `${startOfDay(collab.deadline)}`, label: fmtDay(collab.deadline) });
    }
    return out;
  }, [campaign, collab, now]);

  if (!collab) {
    return (
      <Screen tab="campaigns">
        <BackRow />
        <EmptyState icon="document-text-outline" title="Agreement not found" />
      </Screen>
    );
  }

  const hasGift = deal !== 'paid';
  const hasFee = deal !== 'barter';

  function save() {
    if (!collab) return;
    const feeValue = hasFee ? parseAmount(fee) : 0;
    const deadlineAt = Number(deadline) + 18 * 60 * 60 * 1000;
    actions.updateCollab(
      collab.id,
      { dealType: deal, deliverable, fee: feeValue, deadline: deadlineAt },
      `Agreement saved · ${hasFee ? inr(feeValue) : 'Barter'} · ${deliverable}`,
    );
    if (hasGift) {
      actions.updateGift(collab.id, {
        item: gift.trim() || 'Gift',
        cost: parseAmount(giftCost),
        courierCost: collab.gift?.courierCost ?? 0,
        notes: collab.gift?.notes ?? [],
      });
    } else if (collab.gift && !collab.gift.dispatchedAt) {
      actions.updateCollab(collab.id, { gift: undefined });
    }
    if (remaining.length) {
      const [next, ...rest] = remaining;
      router.replace({
        pathname: '/collab/[id]/agreement',
        params: { id: next, queue: rest.join(','), flow: 'wizard' },
      });
    } else if (flow === 'wizard') {
      showToast({
        icon: 'check',
        title: 'Agreements saved',
        body: `${campaign?.name ?? 'Campaign'} is ready.`,
      });
      router.dismissTo(`/campaign/${collab.campaignId}` as Href);
    } else {
      showToast({ icon: 'check', title: 'Agreement saved' });
      router.back();
    }
  }

  return (
    <Screen
      tab="campaigns"
      footer={
        <Button
          testID="save-agreement"
          label={step ? `Save and next (${step} more)` : 'Save agreement'}
          onPress={save}
        />
      }
    >
      <BackRow
        label={campaign?.name}
        icon={<Ionicons name="megaphone-outline" size={18} color={colors.text} />}
      />
      <Title>Booking agreement</Title>
      <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: space.lg }}>
        {creator ? <Avatar name={creator.name} avatar={creator.avatar} size={72} /> : null}
        <View style={{ marginLeft: 14 }}>
          <Text style={[type.h2, { fontSize: 22 }]}>{creator?.name}</Text>
          <Text style={[type.body, { color: colors.textMuted }]}>
            {agency ? `Through ${agency.name}` : creator?.niche}
          </Text>
        </View>
      </View>
      <GuideLink
        testID="guide-link-agreement"
        question="What should an agency agreement include?"
      />
      <SelectField
        testID="deal-type"
        inline
        label="Deal type"
        value={deal}
        options={(Object.keys(DEAL_LABEL) as DealType[]).map((d) => ({
          value: d,
          label: DEAL_LABEL[d],
        }))}
        onChange={setDeal}
      />
      <SelectField
        inline
        label="Deliverable"
        value={deliverable}
        options={DELIVERABLES.map((d) => ({ value: d, label: d }))}
        onChange={setDeliverable}
      />
      {hasFee ? (
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Text style={[type.label, { width: 104, marginBottom: space.md }]}>
            {agency ? 'Quote' : 'Fee'}
          </Text>
          <View style={{ flex: 1 }}>
            <Field
              testID="fee"
              prefix="₹"
              value={fee}
              onChangeText={(v) => setFee(v.replace(/[^\d]/g, ''))}
              keyboardType="number-pad"
              placeholder="6000"
            />
          </View>
        </View>
      ) : (
        <View style={{ marginBottom: space.md }}>
          <Pill label="Barter: no fee, gift only" tone="accent" icon="gift-outline" />
        </View>
      )}
      {hasGift ? (
        <>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Text style={[type.label, { width: 104, marginBottom: space.md }]}>Gift</Text>
            <View style={{ flex: 1 }}>
              <Field value={gift} onChangeText={setGift} placeholder="e.g. Winter tasting kit" />
            </View>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Text style={[type.label, { width: 104, marginBottom: space.md }]}>Gift cost</Text>
            <View style={{ flex: 1 }}>
              <Field
                prefix="₹"
                value={giftCost}
                onChangeText={(v) => setGiftCost(v.replace(/[^\d]/g, ''))}
                keyboardType="number-pad"
              />
            </View>
          </View>
        </>
      ) : null}
      <SelectField
        inline
        label="Deadline"
        value={deadline}
        options={dates}
        onChange={setDeadline}
        icon={<Ionicons name="calendar-outline" size={18} color={colors.text} />}
      />
      <Text style={type.small}>
        Fee and deliverable apply to {campaign?.name} only. Other campaigns keep their own terms.
      </Text>
    </Screen>
  );
}
