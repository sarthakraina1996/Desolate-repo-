// Campaign report: committed spend (fees, gifts, courier) and published results.
import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { BackRow, Screen, WorkspaceSwitcher } from '../../../../components/chrome';
import { showDialog } from '../../../../components/dialog';
import { ProBadge, ProLock, useIsPro } from '../../../../components/pro';
import { TourSpot } from '../../../../components/tour';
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
import { compactIndian, domainOf, fmtShort, groupIndian, inr } from '../../../../lib/format';
import {
  campaignFootfall,
  campaignSpend,
  collabsForCampaign,
  creatorById,
} from '../../../../store/selectors';
import { useStore } from '../../../../store/store';
import { colors, radius, space, type } from '../../../../theme';

/** Visits needed before a return or cost per visit is shown. */
const MIN_VISITS = 3;

/** ₹12,980 → ₹13K, so it fits a small tile. */
function shortRupees(n: number): string {
  if (n >= 1e5) return `₹${compactIndian(n)}`;
  if (n >= 1e4) return `₹${Math.round(n / 1000)}K`;
  return `₹${groupIndian(n)}`;
}

export default function ReportScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { state } = useStore();
  const pro = useIsPro();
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
  const measured = cols.filter((c) => c.reach != null || c.engagements != null);
  const fromInstagram = measured.filter((c) => c.metricsSource === 'instagram').length;
  const source =
    measured.length && fromInstagram === measured.length
      ? 'instagram'
      : fromInstagram
        ? 'mixed'
        : 'manual';
  const footfall = campaignFootfall(state, campaign);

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
        action={
          source === 'instagram' ? (
            <Pill label="From Instagram" tone="green" icon="logo-instagram" />
          ) : source === 'mixed' ? (
            <Pill label="Instagram + manual" tone="accent" icon="git-merge-outline" />
          ) : (
            <Pill label="Entered manually" tone="accent" icon="create-outline" />
          )
        }
      />
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Card style={s.tile} testID="published-count">
          <Text style={s.metric}>
            {spend.published}/{cols.length}
          </Text>
          <Text style={s.tileLabel}>posts published</Text>
        </Card>
        <Card style={s.tile}>
          <Text style={s.metric} numberOfLines={1} adjustsFontSizeToFit>
            {spend.hasMetrics ? compactIndian(spend.reach) : '—'}
          </Text>
          <Text style={s.tileLabel}>reach</Text>
        </Card>
        <Card style={s.tile}>
          <Text style={s.metric} numberOfLines={1} adjustsFontSizeToFit>
            {spend.hasMetrics ? compactIndian(spend.engagements) : '—'}
          </Text>
          <Text style={s.tileLabel}>engagements</Text>
        </Card>
      </View>
      <Text style={[type.tiny, { marginTop: 6 }]}>
        {source === 'instagram'
          ? 'Reach and engagements are fetched from each creator’s connected Instagram.'
          : source === 'mixed'
            ? 'Reach and engagements: some fetched from Instagram, the rest typed in by your team.'
            : 'Reach and engagements are typed in by your team from each platform’s insights.'}
      </Text>

      <SectionHeader title="Footfall from creator codes" action={pro ? <ProBadge /> : undefined} />
      <TourSpot id="footfall">
        {pro ? (
          <View testID="footfall">
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Card style={s.tile}>
                <Text style={s.metric}>{groupIndian(footfall.visits)}</Text>
                <Text style={s.tileLabel}>café visits</Text>
              </Card>
              <Card style={s.tile}>
                <Text style={s.metric}>{groupIndian(footfall.newCustomers)}</Text>
                <Text style={s.tileLabel}>new customers</Text>
              </Card>
              <Card style={s.tile}>
                <Text style={s.metric} numberOfLines={1}>
                  {shortRupees(footfall.sales)}
                </Text>
                <Text style={s.tileLabel}>in bills</Text>
              </Card>
            </View>
            {footfall.visits && footfall.cost ? (
              <View style={[s.remaining, { marginBottom: 0 }]}>
                <Text style={[type.body, { flex: 1, fontWeight: '700' }]}>
                  {inr(footfall.sales)} in bills for {inr(footfall.cost)} spent
                </Text>
                {/* A ratio from a handful of visits says little, so it waits for more data. */}
                {footfall.visits >= MIN_VISITS ? (
                  <Text style={[type.h3, { fontWeight: '800', color: colors.primary }]}>
                    {(footfall.return ?? 0).toFixed(1)}×
                  </Text>
                ) : (
                  <Text style={type.small}>Early days</Text>
                )}
              </View>
            ) : null}
            {footfall.rows.map((r) => (
              <Pressable
                key={r.collab.id}
                testID={`footfall-${r.collab.creatorId}`}
                onPress={() => router.push(`/collab/${r.collab.id}` as Href)}
                style={({ pressed }) => [
                  s.ffRow,
                  pressed && { backgroundColor: colors.surfaceAlt },
                ]}
              >
                {r.creator ? (
                  <Avatar name={r.creator.name} avatar={r.creator.avatar} size={36} />
                ) : null}
                <View style={{ flex: 1, marginLeft: 10 }}>
                  <Text style={type.h3} numberOfLines={1}>
                    {r.creator?.name ?? 'Creator'}
                  </Text>
                  <Text style={s.code}>{r.collab.code ?? 'No code'}</Text>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={[type.body, { fontWeight: '800' }]}>
                    {r.visits
                      ? `${r.visits} ${r.visits === 1 ? 'visit' : 'visits'} · ₹${groupIndian(r.sales)}`
                      : 'No visits yet'}
                  </Text>
                  {r.visits >= MIN_VISITS && r.costPerVisit != null ? (
                    <Text style={type.small}>{inr(r.costPerVisit)} per visit</Text>
                  ) : r.newCustomers ? (
                    <Text style={type.small}>{r.newCustomers} new</Text>
                  ) : null}
                </View>
                <Ionicons
                  name="chevron-forward"
                  size={16}
                  color={colors.text}
                  style={{ marginLeft: 6 }}
                />
              </Pressable>
            ))}
            <Text style={[type.tiny, { marginTop: 6 }]}>
              Counted when staff enter a creator’s code while recording a bill. “New” means the
              customer joined loyalty on that visit.
            </Text>
          </View>
        ) : (
          <ProLock
            testID="locked-footfall"
            icon="ticket-outline"
            title="See who brought customers in"
            body="Give each creator a code. Café visits, new customers and sales from each one show here, with the cost per visit."
          />
        )}
      </TourSpot>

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
                    style={[type.small, { color: colors.primary, fontWeight: '700' }]}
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
    backgroundColor: colors.successSoft,
    borderRadius: radius.lg,
    padding: space.xl,
    marginBottom: space.md,
  },
  big: {
    fontSize: 46,
    fontWeight: '800',
    color: colors.primary,
    letterSpacing: -1.2,
    marginVertical: 6,
  },
  remaining: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: colors.successSoft,
    borderRadius: radius.md,
    padding: 16,
    marginVertical: space.md,
  },
  metric: { fontSize: 21, fontWeight: '800', color: colors.primary },
  tile: { flex: 1, paddingHorizontal: 10, paddingVertical: 14 },
  tileLabel: { fontSize: 13, color: colors.textMuted },
  ffRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.borderStrong,
  },
  code: {
    alignSelf: 'flex-start',
    marginTop: 2,
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.6,
    color: colors.accentText,
    backgroundColor: colors.accentSoft,
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 1,
    overflow: 'hidden',
  },
});
