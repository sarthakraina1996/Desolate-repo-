// Campaign detail: brief, spend, creators booked through each agency, PR kits and conversations.
import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { AgencyMark } from '../../../../components/agency';
import { BackRow, Screen } from '../../../../components/chrome';
import { CoverPicker } from '../../../../components/cover';
import {
  Avatar,
  Button,
  Card,
  ChannelIcon,
  EmptyState,
  Pill,
  ProgressBar,
  SectionHeader,
  StagePill,
  Title,
} from '../../../../components/ui';
import { firstName, fmtListTime, fmtShort, inr } from '../../../../lib/format';
import {
  agencyById,
  agencyForConversation,
  campaignSpend,
  collabsForCampaign,
  creatorById,
  isCampaignActive,
} from '../../../../store/selectors';
import { useNow, useStore } from '../../../../store/store';
import { STAGE_LABEL, STAGES, type Collab } from '../../../../store/types';
import { colors, radius, space, type } from '../../../../theme';

export default function CampaignScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { state, actions } = useStore();
  /** Bookings grouped by the agency they went through, in the order first booked. */
  const groupByAgency = (list: Collab[]): [string, Collab[]][] => {
    const groups = new Map<string, Collab[]>();
    for (const col of list) {
      const key = creatorById(state, col.creatorId)?.agencyId ?? '';
      groups.set(key, [...(groups.get(key) ?? []), col]);
    }
    return [...groups.entries()];
  };
  const now = useNow();
  const [briefOpen, setBriefOpen] = useState(false);
  const campaign = state.campaigns.find((c) => c.id === id);

  if (!campaign) {
    return (
      <Screen tab="campaigns">
        <BackRow />
        <EmptyState icon="megaphone-outline" title="Campaign not found" />
      </Screen>
    );
  }

  const cols = collabsForCampaign(state, campaign.id);
  const spend = campaignSpend(state, campaign);
  const kits = cols.filter((c) => c.gift);
  const delivered = kits.filter((c) => c.gift?.deliveredAt).length;
  const convs = state.conversations
    .filter((c) => cols.some((col) => col.id === c.collabId))
    .sort((a, b) => b.updatedAt - a.updatedAt);
  const counts = STAGES.map((st) => ({ st, n: cols.filter((c) => c.stage === st).length })).filter(
    (x) => x.n,
  );

  return (
    <Screen tab="campaigns">
      <BackRow
        label="Campaigns"
        icon={<Ionicons name="megaphone-outline" size={18} color={colors.text} />}
      />
      <Title style={{ marginBottom: 4 }}>{campaign.name}</Title>
      <Text style={[type.small, { marginBottom: space.md }]}>
        {fmtShort(campaign.startDate)} – {fmtShort(campaign.endDate)} ·{' '}
        {isCampaignActive(campaign, now) ? 'Active' : 'Completed'}
      </Text>
      <CoverPicker
        testID="change-cover"
        value={campaign}
        onChange={(next) => actions.updateCampaign(campaign.id, next)}
      />

      {campaign.brief ? (
        <Pressable onPress={() => setBriefOpen((o) => !o)} style={{ marginTop: space.md }}>
          <Text style={type.label}>Brief</Text>
          <Text style={[type.body, { marginTop: 4 }]} numberOfLines={briefOpen ? undefined : 2}>
            {campaign.brief}
          </Text>
          <Text style={{ color: colors.primary, fontWeight: '700', marginTop: 4 }}>
            {briefOpen ? 'Show less' : 'Show more'}
          </Text>
        </Pressable>
      ) : null}

      <Card
        testID="spend-card"
        onPress={() => router.push(`/campaign/${campaign.id}/report` as Href)}
        style={{
          marginTop: space.lg,
          backgroundColor: colors.successSoft,
          borderColor: colors.successSoft,
        }}
      >
        <View
          style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
        >
          <Text style={type.h3}>Committed so far</Text>
          <Ionicons name="chevron-forward" size={18} color={colors.text} />
        </View>
        <Text style={s.big}>{inr(spend.committed)}</Text>
        <ProgressBar value={spend.committed} max={spend.budget} />
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 }}>
          <Text style={type.small}>{inr(spend.remaining)} remaining</Text>
          <Text style={type.small}>of {inr(spend.budget)}</Text>
        </View>
      </Card>

      <View style={{ flexDirection: 'row', gap: space.md, marginTop: space.md }}>
        <Card
          testID="kits-tile"
          onPress={() => router.push(`/campaign/${campaign.id}/kits` as Href)}
          style={{ flex: 1 }}
        >
          <Ionicons name="gift-outline" size={24} color={colors.accent} />
          <Text style={[type.h3, { marginTop: 6 }]}>PR kits</Text>
          <Text style={type.small}>
            {delivered}/{kits.length} delivered
          </Text>
        </Card>
        <Card
          testID="report-tile"
          onPress={() => router.push(`/campaign/${campaign.id}/report` as Href)}
          style={{ flex: 1 }}
        >
          <Ionicons name="stats-chart-outline" size={24} color={colors.accent} />
          <Text style={[type.h3, { marginTop: 6 }]}>Report</Text>
          <Text style={type.small}>
            {spend.published}/{cols.length} published
          </Text>
        </Card>
      </View>

      <SectionHeader
        title="Creators booked"
        action={<Pill label={`${cols.length}`} tone="beige" />}
      />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: space.sm }}>
        {counts.map(({ st, n }) => (
          <Pill key={st} label={`${STAGE_LABEL[st]} ${n}`} tone="beige" />
        ))}
      </View>
      {groupByAgency(cols).map(([agencyId, group]) => {
        const agency = agencyById(state, agencyId);
        return (
          <View key={agencyId || 'none'} testID={`campaign-agency-${agencyId || 'none'}`}>
            <Pressable
              disabled={!agency}
              onPress={() => agency && router.push(`/agency/${agency.id}` as Href)}
              style={s.agencyHead}
            >
              {agency ? <AgencyMark agency={agency} size={26} /> : null}
              <Text style={[type.label, { flex: 1 }]} numberOfLines={1}>
                {agency ? `Through ${agency.name}` : 'No agency'}
              </Text>
              <Text style={type.small}>{group.length}</Text>
            </Pressable>
            {group.map((col) => {
              const cr = creatorById(state, col.creatorId);
              if (!cr) return null;
              return (
                <Card
                  key={col.id}
                  testID={`collab-${col.creatorId}`}
                  onPress={() => router.push(`/collab/${col.id}` as Href)}
                  style={s.row}
                >
                  <Avatar name={cr.name} avatar={cr.avatar} size={52} />
                  <View style={{ flex: 1, marginLeft: 12 }}>
                    <Text style={type.h3}>{cr.name}</Text>
                    <Text style={type.small} numberOfLines={1}>
                      {col.deliverable} · {col.dealType === 'barter' ? 'Barter' : inr(col.fee)}
                    </Text>
                    <View style={{ marginTop: 4 }}>
                      <StagePill stage={col.stage} />
                    </View>
                  </View>
                  <Ionicons name="chevron-forward" size={20} color={colors.text} />
                </Card>
              );
            })}
          </View>
        );
      })}
      <Button
        testID="add-creators"
        label="Book through an agency"
        icon="add"
        variant="secondary"
        onPress={() => router.push(`/campaign/${campaign.id}/choose` as Href)}
        style={{ marginTop: space.sm }}
      />

      <SectionHeader title="Conversations" />
      {convs.length === 0 ? (
        <Text style={type.small}>Conversations linked to this campaign appear here.</Text>
      ) : (
        convs.map((c) => {
          const cr = creatorById(state, c.creatorId);
          const last = [...c.messages]
            .reverse()
            .find((m) => m.direction === 'in' || m.direction === 'out');
          return (
            <Card
              key={c.id}
              testID={`campaign-conv-${c.id}`}
              onPress={() => router.push(`/conversation/${c.id}` as Href)}
              style={s.row}
            >
              <ChannelIcon channel={c.channel} size={24} />
              <View style={{ flex: 1, marginLeft: 12 }}>
                <Text style={type.h3} numberOfLines={1}>
                  {agencyForConversation(state, c)?.name ?? c.contact.name}
                  {cr ? ` · ${firstName(cr.name)}` : ''}
                </Text>
                <Text style={type.small} numberOfLines={1}>
                  {c.channel === 'email'
                    ? c.subject
                    : `${last?.direction === 'out' ? 'You: ' : ''}${last?.body ?? ''}`}
                </Text>
              </View>
              <Text style={type.tiny}>{fmtListTime(c.updatedAt, now)}</Text>
              {c.unread ? <View style={s.dot} /> : null}
            </Card>
          );
        })
      )}
    </Screen>
  );
}

const s = StyleSheet.create({
  cover: { width: '100%', height: 140, borderRadius: radius.lg },
  agencyHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: space.sm,
    marginBottom: 6,
  },
  big: {
    fontSize: 40,
    fontWeight: '800',
    color: colors.primary,
    letterSpacing: -1,
    marginVertical: 6,
  },
  row: { flexDirection: 'row', alignItems: 'center', marginBottom: 10, paddingVertical: 12 },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.accent, marginLeft: 8 },
});
