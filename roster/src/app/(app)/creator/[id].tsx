// Creator profile: the agency that represents them, their fit, private notes, campaign history and
// every conversation about them.
import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { AgencyMark } from '../../../components/agency';
import { BackRow, Screen } from '../../../components/chrome';
import { showDialog } from '../../../components/dialog';
import { FitCard } from '../../../components/fit';
import { ProBadge, ProLock, useIsPro } from '../../../components/pro';
import { TourSpot } from '../../../components/tour';
import {
  Avatar,
  Card,
  ChannelIcon,
  EmptyState,
  KeyValueRow,
  Notice,
  SectionHeader,
  StagePill,
} from '../../../components/ui';
import { compactIndian, firstName, fmtListTime, groupIndian, inr } from '../../../lib/format';
import {
  agencyOf,
  campaignById,
  collabsForCreator,
  conversationsForCreator,
  creatorScorecard,
} from '../../../store/selectors';
import { fitSummary, reportHref, researchCreator } from '../../../store/research';
import { useNow, useStore } from '../../../store/store';
import { DEAL_LABEL } from '../../../store/types';
import { colors, radius, space, type } from '../../../theme';

export default function CreatorProfile() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { state, actions } = useStore();
  const now = useNow();
  const pro = useIsPro();
  const creator = state.creators.find((c) => c.id === id);

  if (!creator) {
    return (
      <Screen tab="agencies">
        <BackRow />
        <EmptyState icon="person-outline" title="Creator not found" />
      </Screen>
    );
  }

  const collabs = collabsForCreator(state, creator.id).sort(
    (a, b) =>
      (campaignById(state, b.campaignId)?.startDate ?? 0) -
      (campaignById(state, a.campaignId)?.startDate ?? 0),
  );
  const convs = conversationsForCreator(state, creator.id);
  const agency = agencyOf(state, creator);

  function edit(field: 'notes', title: string) {
    if (!creator) return;
    showDialog({
      title,
      input: { initial: creator[field] ?? '', multiline: true },
      actions: [
        { label: 'Cancel', style: 'cancel' },
        {
          label: 'Save',
          style: 'primary',
          onPress: (v) => actions.updateCreator(creator.id, { [field]: v.trim() }),
        },
      ],
    });
  }

  return (
    <Screen tab="agencies">
      <BackRow
        label={agency?.name ?? 'Agencies'}
        icon={<Ionicons name="business-outline" size={18} color={colors.text} />}
      />
      <View style={{ flexDirection: 'row', alignItems: 'center', marginVertical: space.md }}>
        <Avatar name={creator.name} avatar={creator.avatar} size={104} />
        <View style={{ marginLeft: space.lg, flex: 1 }}>
          <Text style={[type.title, { fontSize: 28, marginBottom: 2 }]}>{creator.name}</Text>
          <Text style={[type.body, { color: colors.textMuted }]}>{creator.handle}</Text>
          <Text style={[type.body, { color: colors.textMuted }]}>
            {creator.niche} creator · {creator.city}
          </Text>
        </View>
      </View>

      {agency ? (
        <Card
          testID="creator-agency"
          onPress={() => router.push(`/agency/${agency.id}` as Href)}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: space.sm }}
        >
          <AgencyMark agency={agency} size={44} />
          <View style={{ flex: 1 }}>
            <Text style={type.tiny}>REPRESENTED BY</Text>
            <Text style={type.h3} numberOfLines={1}>
              {agency.name}
            </Text>
            <Text style={type.small} numberOfLines={1}>
              Book through {agency.contact.name}, {agency.contact.role.toLowerCase()}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={20} color={colors.text} />
        </Card>
      ) : (
        <Notice
          icon="business-outline"
          title="No agency yet"
          body="Bookings go through the creator’s agency. Add them to an agency’s roster from the agency’s page."
        />
      )}
      <KeyValueRow icon="apps-outline" label="Platforms" value={creator.platforms.join(', ')} />
      {creator.followers ? (
        <KeyValueRow
          icon="people-outline"
          label="Followers"
          value={compactIndian(creator.followers)}
        />
      ) : null}

      {creator.handle ? (
        <>
          <SectionHeader title={`Right for ${state.workspace.name}?`} />
          <FitSection handle={creator.handle} first={firstName(creator.name)} now={now} />
        </>
      ) : null}

      <SectionHeader title="Scorecard" action={pro ? <ProBadge /> : undefined} />
      <TourSpot id="scorecard">
        {pro ? (
          <Scorecard creatorId={creator.id} name={creator.name} />
        ) : (
          <ProLock
            testID="locked-scorecard"
            icon="ribbon-outline"
            title="Creator scorecard"
            body={`On-time rate, cost per engagement, café visits and sales from ${firstName(creator.name)} across all your campaigns.`}
          />
        )}
      </TourSpot>

      <SectionHeader
        title="Private notes"
        action={
          <Pressable onPress={() => edit('notes', 'Private notes')} hitSlop={8} testID="edit-notes">
            <Text style={{ color: colors.primary, fontWeight: '700', fontSize: 16 }}>Edit</Text>
          </Pressable>
        }
      />
      <Card style={{ backgroundColor: colors.accentSoft, borderColor: colors.accentSoft }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 6 }}>
          <Ionicons name="lock-closed" size={13} color={colors.accentText} />
          <Text style={{ fontSize: 12, fontWeight: '800', color: colors.accentText }}>
            ONLY YOUR TEAM SEES THIS
          </Text>
        </View>
        <Text style={type.body}>{creator.notes || 'No notes yet.'}</Text>
      </Card>

      <SectionHeader title="Campaign history" />
      {collabs.length === 0 ? (
        <Text style={type.small}>
          Not booked yet. Book them through {agency?.name ?? 'their agency'} from a campaign.
        </Text>
      ) : (
        collabs.map((col) => {
          const camp = campaignById(state, col.campaignId);
          return (
            <Card
              key={col.id}
              testID={`history-${col.id}`}
              onPress={() => router.push(`/collab/${col.id}` as Href)}
              style={{ marginBottom: 10 }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <View style={{ flex: 1 }}>
                  <Text style={type.h3}>{camp?.name}</Text>
                  <Text style={type.small}>
                    {col.deliverable} · {col.dealType === 'barter' ? 'Barter' : inr(col.fee)} ·{' '}
                    {DEAL_LABEL[col.dealType]}
                  </Text>
                </View>
                <StagePill stage={col.stage} />
              </View>
            </Card>
          );
        })
      )}

      <SectionHeader title="Messages" />
      {convs.length === 0 ? (
        <Text style={type.small}>No conversations about {firstName(creator.name)} yet.</Text>
      ) : (
        convs.map((c) => {
          const last = [...c.messages]
            .reverse()
            .find((m) => m.direction === 'in' || m.direction === 'out');
          return (
            <Card
              key={c.id}
              testID={`creator-conv-${c.id}`}
              onPress={() => router.push(`/conversation/${c.id}` as Href)}
              style={{ marginBottom: 10 }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <ChannelIcon channel={c.channel} size={22} />
                <View style={{ flex: 1 }}>
                  <Text style={type.h3} numberOfLines={1}>
                    {c.channel === 'email' ? c.subject : `WhatsApp with ${c.contact.name}`}
                  </Text>
                  <Text style={type.small} numberOfLines={1}>
                    {last?.direction === 'out' ? 'You: ' : ''}
                    {last?.body}
                  </Text>
                </View>
                <Text style={type.tiny}>{fmtListTime(c.updatedAt, now)}</Text>
                {c.unread ? (
                  <View
                    style={{
                      width: 10,
                      height: 10,
                      borderRadius: 5,
                      backgroundColor: colors.accent,
                    }}
                  />
                ) : null}
              </View>
            </Card>
          );
        })
      )}
    </Screen>
  );
}

/** The creator's fit from their public profile, or a way to look them up. */
function FitSection({ handle, first, now }: { handle: string; first: string; now: number }) {
  const { state } = useStore();
  const report = researchCreator(state, handle, now);
  if (report) return <FitCard testID="creator-fit" fit={fitSummary(report)} />;
  return (
    <Card testID="creator-fit-check" onPress={() => router.push(reportHref(handle) as Href)}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Ionicons name="sparkles" size={20} color={colors.primary} />
        <Text style={[type.body, { flex: 1 }]}>
          Check {first}’s public profile, brands and audience
        </Text>
        <Ionicons name="chevron-forward" size={18} color={colors.text} />
      </View>
    </Card>
  );
}

/** Studio Pro: how this creator has performed across every campaign. */
function Scorecard({ creatorId, name }: { creatorId: string; name: string }) {
  const { state } = useStore();
  const sc = creatorScorecard(state, creatorId);
  const first = firstName(name);
  if (!sc.published) {
    return (
      <Card testID="scorecard">
        <Text style={type.body}>
          No published posts yet. The scorecard fills in as {first}’s posts go live.
        </Text>
        <Text style={[type.small, { marginTop: 4 }]}>
          {sc.campaigns} {sc.campaigns === 1 ? 'campaign' : 'campaigns'} so far · {inr(sc.cost)}{' '}
          committed
        </Text>
      </Card>
    );
  }
  const tiles = [
    { value: `${sc.onTime}/${sc.published}`, label: 'posts on time' },
    {
      value: sc.costPerEngagement != null ? `₹${sc.costPerEngagement.toFixed(2)}` : '—',
      label: 'per engagement',
    },
    { value: compactIndian(sc.engagements), label: 'engagements' },
    { value: groupIndian(sc.visits), label: 'café visits from code' },
    { value: `₹${compactIndian(sc.sales)}`, label: 'in bills from code' },
    { value: `₹${compactIndian(sc.cost)}`, label: 'spent so far' },
  ];
  const good = sc.onTimeRate === 100 && ((sc.costPerEngagement ?? 99) <= 2 || sc.visits >= 5);
  return (
    <View testID="scorecard">
      <View style={sx.grid}>
        {tiles.map((t) => (
          <View key={t.label} style={sx.tile}>
            <Text style={sx.value} numberOfLines={1} adjustsFontSizeToFit>
              {t.value}
            </Text>
            <Text style={type.tiny}>{t.label}</Text>
          </View>
        ))}
      </View>
      {good ? (
        <Notice
          tone="green"
          icon="thumbs-up-outline"
          title="Worth booking again"
          body={`On time on every post${sc.costPerEngagement != null ? `, ₹${sc.costPerEngagement.toFixed(2)} per engagement` : ''}${sc.visits ? `, and ${sc.visits} café visits from ${first}’s code` : ''}.`}
        />
      ) : sc.onTimeRate != null && sc.onTimeRate < 100 ? (
        <Notice
          icon="time-outline"
          title={`Late on ${sc.published - sc.onTime} of ${sc.published} posts`}
          body="Agree a firm date and turn on deadline reminders next time."
        />
      ) : null}
    </View>
  );
}

const sx = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: space.md },
  tile: {
    flexBasis: '31%',
    flexGrow: 1,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: 10,
    paddingVertical: 10,
  },
  value: { fontSize: 20, fontWeight: '800', color: colors.primary, letterSpacing: -0.4 },
});
