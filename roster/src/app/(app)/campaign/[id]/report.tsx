// Campaign report: committed spend (fees, gifts, courier) and published results.
import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { BackRow, Screen, WorkspaceSwitcher } from '../../../../components/chrome';
import { showDialog } from '../../../../components/dialog';
import {
  Avatar,
  CampaignLinkBar,
  Card,
  EmptyState,
  KeyValueRow,
  Pill,
  ProgressBar,
  SectionHeader,
  Title,
  TruckIcon,
} from '../../../../components/ui';
import { compactIndian, domainOf, fmtShort, inr } from '../../../../lib/format';
import { campaignSpend, collabsForCampaign, creatorById } from '../../../../store/selectors';
import { useStore } from '../../../../store/store';
import { colors, radius, space, type } from '../../../../theme';

export default function ReportScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { state } = useStore();
  const campaign = state.campaigns.find((c) => c.id === id);
  if (!campaign) {
    return (
      <Screen tab="campaigns">
        <BackRow />
        <EmptyState icon="stats-chart-outline" title="Campaign not found" />
      </Screen>
    );
  }
  const spend = campaignSpend(state, campaign);
  const cols = collabsForCampaign(state, campaign.id);
  const published = cols.filter((c) => c.stage === 'published');

  return (
    <Screen tab="campaigns">
      <BackRow />
      <WorkspaceSwitcher />
      <CampaignLinkBar name={campaign.name} onPress={() => router.back()} />
      <Title style={{ marginTop: space.md }}>Campaign report</Title>

      <View style={s.committed} testID="committed">
        <Text style={[type.h3, { fontSize: 19 }]}>Committed so far</Text>
        <Text style={s.big}>{inr(spend.committed)}</Text>
        <ProgressBar value={spend.committed} max={spend.budget} />
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 }}>
          <Text style={type.small}>{inr(spend.committed)}</Text>
          <Text style={type.small}>{inr(spend.budget)}</Text>
        </View>
      </View>

      <KeyValueRow icon="person-outline" label="Creator fees" value={inr(spend.fees)} />
      <KeyValueRow icon="gift-outline" label="Gift cost" value={inr(spend.gifts)} />
      <KeyValueRow
        customIcon={<TruckIcon size={21} />}
        label="Courier"
        value={inr(spend.courier)}
      />
      <View style={[s.remaining, spend.remaining < 0 && { backgroundColor: colors.dangerSoft }]}>
        <Text style={[type.h3, { fontWeight: '800' }]}>
          {spend.remaining < 0 ? 'Over budget' : 'Budget remaining'}
        </Text>
        <Text
          style={[
            type.h3,
            { fontWeight: '800', color: spend.remaining < 0 ? colors.danger : colors.text },
          ]}
        >
          {inr(Math.abs(spend.remaining))}
        </Text>
      </View>
      <Text style={type.tiny}>
        Fees count once a creator is confirmed. Gift and courier costs count once a kit is
        dispatched.
      </Text>

      <SectionHeader
        title="Results"
        action={<Pill label="Entered manually" tone="saffron" icon="create-outline" />}
      />
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Card style={s.tile} testID="published-count">
          <Text style={s.metric}>
            {spend.published}/{cols.length}
          </Text>
          <Text style={type.small}>posts published</Text>
        </Card>
        <Card style={s.tile}>
          <Text style={s.metric} numberOfLines={1} adjustsFontSizeToFit>
            {spend.hasMetrics ? compactIndian(spend.reach) : '—'}
          </Text>
          <Text style={type.small}>reach*</Text>
        </Card>
        <Card style={s.tile}>
          <Text style={s.metric} numberOfLines={1} adjustsFontSizeToFit>
            {spend.hasMetrics ? compactIndian(spend.engagements) : '—'}
          </Text>
          <Text style={type.small}>engagements*</Text>
        </Card>
      </View>
      <Text style={[type.tiny, { marginTop: 6 }]}>
        * Typed in by your team from each platform’s insights. Not fetched automatically.
      </Text>

      <SectionHeader title="Published posts" />
      {published.length === 0 ? (
        <Text style={type.small}>
          No posts live yet. Add the published URL on each creator’s deliverable.
        </Text>
      ) : (
        published.map((col) => {
          const cr = creatorById(state, col.creatorId);
          return (
            <Card
              key={col.id}
              testID={`published-${col.creatorId}`}
              onPress={() => router.push(`/collab/${col.id}` as Href)}
              style={{ marginBottom: 10 }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                {cr ? <Avatar name={cr.name} avatar={cr.avatar} size={44} /> : null}
                <View style={{ flex: 1, marginLeft: 12 }}>
                  <Text style={type.h3}>{cr?.name}</Text>
                  <Text style={type.small}>
                    {col.deliverable} · {col.publishedAt ? fmtShort(col.publishedAt) : ''}
                  </Text>
                  <Text
                    style={[type.small, { color: colors.green, fontWeight: '700' }]}
                    numberOfLines={1}
                    onPress={() => showDialog({ title: 'Published post', body: col.publishedUrl })}
                  >
                    {col.publishedUrl ? domainOf(col.publishedUrl) : ''}{' '}
                    <Ionicons name="open-outline" size={12} />
                  </Text>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={type.small}>
                    {col.reach != null ? `${compactIndian(col.reach)} reach` : 'No reach yet'}
                  </Text>
                  <Text style={type.small}>
                    {col.engagements != null ? `${compactIndian(col.engagements)} eng.` : ''}
                  </Text>
                </View>
              </View>
            </Card>
          );
        })
      )}

      <SectionHeader title="By creator" />
      {cols.map((col) => {
        const cr = creatorById(state, col.creatorId);
        const fee =
          col.dealType !== 'barter' &&
          ['confirmed', 'draft_received', 'changes_requested', 'approved', 'published'].includes(
            col.stage,
          )
            ? col.fee
            : 0;
        const gift = col.gift?.dispatchedAt ? col.gift.cost + col.gift.courierCost : 0;
        return (
          <KeyValueRow
            key={col.id}
            customIcon={cr ? <Avatar name={cr.name} avatar={cr.avatar} size={24} /> : undefined}
            label={cr?.name.split(' ')[0] ?? ''}
            value={`${inr(fee + gift)}${gift ? ` (gift ${inr(gift)})` : ''}`}
            onPress={() => router.push(`/collab/${col.id}` as Href)}
          />
        );
      })}
    </Screen>
  );
}

const s = StyleSheet.create({
  committed: {
    backgroundColor: colors.greenSoft,
    borderRadius: radius.lg,
    padding: space.xl,
    marginBottom: space.md,
  },
  big: {
    fontSize: 46,
    fontWeight: '800',
    color: colors.green,
    letterSpacing: -1.2,
    marginVertical: 6,
  },
  remaining: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: colors.greenSoft,
    borderRadius: radius.md,
    padding: 16,
    marginVertical: space.md,
  },
  metric: { fontSize: 21, fontWeight: '800', color: colors.green },
  tile: { flex: 1, paddingHorizontal: 12, paddingVertical: 14 },
});
