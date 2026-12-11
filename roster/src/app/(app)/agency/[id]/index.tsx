// Agency profile: who to talk to, what they charge, their roster, their fit for the business, and
// every booking and conversation with them.
import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { AgencyFitCard, AgencyMark } from '../../../../components/agency';
import { BackRow, Screen } from '../../../../components/chrome';
import { showDialog } from '../../../../components/dialog';
import { FitPill } from '../../../../components/fit';
import { ProBadge, ProLock, useIsPro } from '../../../../components/pro';
import {
  Avatar,
  Button,
  Card,
  ChannelIcon,
  EmptyState,
  KeyValueRow,
  Notice,
  OptionSheet,
  SectionHeader,
  StagePill,
} from '../../../../components/ui';
import { compactIndian, firstName, fmtListTime, groupIndian, inr } from '../../../../lib/format';
import { agencyReport } from '../../../../store/agencies';
import {
  agencyById,
  agencyScorecard,
  campaignById,
  collabsForAgency,
  conversationsForAgency,
  creatorById,
  isCampaignActive,
} from '../../../../store/selectors';
import { useNow, useStore } from '../../../../store/store';
import type { Agency } from '../../../../store/types';
import { colors, radius, space, type } from '../../../../theme';

export default function AgencyProfile() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { state, actions } = useStore();
  const now = useNow();
  const pro = useIsPro();
  const [booking, setBooking] = useState(false);
  const agency = agencyById(state, id);

  if (!agency) {
    return (
      <Screen tab="agencies">
        <BackRow />
        <EmptyState icon="business-outline" title="Agency not found" />
      </Screen>
    );
  }

  const report = agencyReport(state, agency.id, now);
  const collabs = collabsForAgency(state, agency.id).sort(
    (a, b) =>
      (campaignById(state, b.campaignId)?.startDate ?? 0) -
      (campaignById(state, a.campaignId)?.startDate ?? 0),
  );
  const convs = conversationsForAgency(state, agency.id);
  const campaigns = state.campaigns.filter((c) => isCampaignActive(c, now));

  function edit(
    field: 'notes' | 'terms' | 'contactName' | 'phone' | 'email' | 'feePercent',
    title: string,
  ) {
    if (!agency) return;
    const initial =
      field === 'notes' || field === 'terms'
        ? agency[field]
        : field === 'feePercent'
          ? String(agency.feePercent)
          : field === 'contactName'
            ? agency.contact.name
            : (agency.contact[field] ?? '');
    showDialog({
      title,
      input: { initial, multiline: field === 'notes' || field === 'terms' },
      actions: [
        { label: 'Cancel', style: 'cancel' },
        {
          label: 'Save',
          style: 'primary',
          onPress: (v) => {
            const value = v.trim();
            let patch: Partial<Agency>;
            if (field === 'notes' || field === 'terms') patch = { [field]: value };
            else if (field === 'feePercent')
              patch = { feePercent: Math.max(0, Math.min(50, Number(value) || 0)) };
            else if (field === 'contactName')
              patch = { contact: { ...agency.contact, name: value || agency.contact.name } };
            else patch = { contact: { ...agency.contact, [field]: value || undefined } };
            actions.updateAgency(agency.id, patch);
          },
        },
      ],
    });
  }

  function book() {
    if (!agency) return;
    if (campaigns.length === 1) {
      router.push({
        pathname: '/campaign/[id]/choose',
        params: { id: campaigns[0].id, agency: agency.id },
      });
    } else setBooking(true);
  }

  return (
    <Screen
      tab="agencies"
      footer={
        <Button
          testID="agency-book"
          label="Book creators for a campaign"
          icon="add"
          onPress={book}
        />
      }
    >
      <BackRow
        label="Agencies"
        icon={<Ionicons name="business-outline" size={18} color={colors.text} />}
      />
      <View style={{ flexDirection: 'row', alignItems: 'center', marginVertical: space.md }}>
        <AgencyMark agency={agency} size={92} />
        <View style={{ marginLeft: space.lg, flex: 1 }}>
          <Text style={[type.title, { fontSize: 26, marginBottom: 2 }]}>{agency.name}</Text>
          {agency.handle ? (
            <Text style={[type.body, { color: colors.textMuted }]}>{agency.handle}</Text>
          ) : null}
          <Text style={[type.body, { color: colors.textMuted }]}>
            {agency.specialities.join(', ')} · {agency.city}
          </Text>
        </View>
      </View>
      {agency.about ? (
        <Text style={[type.body, { marginBottom: space.md }]}>{agency.about}</Text>
      ) : null}

      <KeyValueRow
        icon="person-circle-outline"
        label="Talk to"
        value={`${agency.contact.name}, ${agency.contact.role}`}
        onPress={() => edit('contactName', 'Who you deal with')}
      />
      <KeyValueRow
        icon="logo-whatsapp"
        label="WhatsApp"
        value={agency.contact.phone || 'Add number'}
        onPress={() => edit('phone', 'WhatsApp number')}
      />
      <KeyValueRow
        icon="mail-outline"
        label="Email"
        value={agency.contact.email || 'Add email'}
        onPress={() => edit('email', 'Email address')}
      />
      <KeyValueRow
        icon="pricetag-outline"
        label="Agency fee"
        value={`${agency.feePercent}% of creator fees`}
        onPress={() => edit('feePercent', 'Management fee, in %')}
      />

      <SectionHeader
        title="Terms"
        action={
          <Pressable onPress={() => edit('terms', 'Agency terms')} hitSlop={8} testID="edit-terms">
            <Text style={s.link}>Edit</Text>
          </Pressable>
        }
      />
      <Card testID="agency-terms">
        <Text style={type.body}>{agency.terms || 'No terms saved yet.'}</Text>
      </Card>

      {report ? (
        <>
          <SectionHeader title={`Right for ${state.workspace.name}?`} />
          <AgencyFitCard testID="agency-fit" report={report} />
        </>
      ) : null}

      <SectionHeader
        title={`Roster · ${report?.roster.length ?? 0} creators`}
        action={
          <Pressable
            testID="roster-add"
            hitSlop={8}
            onPress={() => router.push({ pathname: '/creator/new', params: { agency: agency.id } })}
          >
            <Text style={s.link}>Add creator</Text>
          </Pressable>
        }
      />
      {report && report.roster.length ? (
        report.roster.map(({ creator, report: r }) => (
          <Card
            key={creator.id}
            testID={`roster-${creator.id}`}
            onPress={() => router.push(`/creator/${creator.id}` as Href)}
            style={s.rosterRow}
          >
            <Avatar name={creator.name} avatar={creator.avatar} size={48} />
            <View style={{ flex: 1, marginLeft: 12 }}>
              <Text style={type.h3} numberOfLines={1}>
                {creator.name}
              </Text>
              <Text style={type.small} numberOfLines={1}>
                {creator.handle} · {creator.niche} · {creator.city}
              </Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 }}>
                {r ? <FitPill label={r.fit.label} tone={r.fit.tone} /> : null}
                {creator.followers ? (
                  <Text style={type.tiny}>{compactIndian(creator.followers)} followers</Text>
                ) : null}
              </View>
            </View>
            <Ionicons name="chevron-forward" size={20} color={colors.text} />
          </Card>
        ))
      ) : (
        <Text style={type.small}>
          No creators on this roster yet. Add the ones they pitch to you.
        </Text>
      )}

      <SectionHeader title="Scorecard" action={pro ? <ProBadge /> : undefined} />
      {pro ? (
        <AgencyScorecard agency={agency} />
      ) : (
        <ProLock
          testID="locked-agency-scorecard"
          icon="ribbon-outline"
          title="Agency scorecard"
          body={`On-time rate, cost per engagement, café visits and sales from every creator you booked through ${agency.name}.`}
        />
      )}

      <SectionHeader
        title="Private notes"
        action={
          <Pressable onPress={() => edit('notes', 'Private notes')} hitSlop={8} testID="edit-notes">
            <Text style={s.link}>Edit</Text>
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
        <Text style={type.body}>{agency.notes || 'No notes yet.'}</Text>
      </Card>

      <SectionHeader title="Bookings" />
      {collabs.length === 0 ? (
        <Text style={type.small}>
          Nothing booked through {agency.name} yet. Book creators from their roster for a campaign.
        </Text>
      ) : (
        collabs.map((col) => {
          const camp = campaignById(state, col.campaignId);
          const creator = creatorById(state, col.creatorId);
          return (
            <Card
              key={col.id}
              testID={`agency-booking-${col.id}`}
              onPress={() => router.push(`/collab/${col.id}` as Href)}
              style={{ marginBottom: 10 }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <View style={{ flex: 1 }}>
                  <Text style={type.h3}>
                    {creator ? firstName(creator.name) : 'Creator'} · {camp?.name}
                  </Text>
                  <Text style={type.small}>
                    {col.deliverable} · {col.dealType === 'barter' ? 'Barter' : inr(col.fee)}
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
        <Text style={type.small}>No WhatsApp or email conversations with them yet.</Text>
      ) : (
        convs.map((c) => {
          const last = [...c.messages]
            .reverse()
            .find((m) => m.direction === 'in' || m.direction === 'out');
          const about = creatorById(state, c.creatorId);
          return (
            <Card
              key={c.id}
              testID={`agency-conv-${c.id}`}
              onPress={() => router.push(`/conversation/${c.id}` as Href)}
              style={{ marginBottom: 10 }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <ChannelIcon channel={c.channel} size={22} />
                <View style={{ flex: 1 }}>
                  <Text style={type.h3} numberOfLines={1}>
                    {c.channel === 'email'
                      ? c.subject
                      : `${c.contact.name}${about ? ` · about ${firstName(about.name)}` : ''}`}
                  </Text>
                  <Text style={type.small} numberOfLines={1}>
                    {last?.direction === 'out' ? 'You: ' : ''}
                    {last?.body}
                  </Text>
                </View>
                <Text style={type.tiny}>{fmtListTime(c.updatedAt, now)}</Text>
                {c.unread ? <View style={s.dot} /> : null}
              </View>
            </Card>
          );
        })
      )}

      <OptionSheet
        visible={booking}
        title={`Book ${agency.name} creators for`}
        options={[
          ...campaigns.map((c) => ({
            value: c.id,
            label: c.name,
            description: 'Pick from the roster',
          })),
          { value: '__new', label: 'A new campaign', description: 'Create it first' },
        ]}
        onSelect={(v) => {
          setBooking(false);
          if (v === '__new') router.push('/campaign/new');
          else
            router.push({
              pathname: '/campaign/[id]/choose',
              params: { id: v, agency: agency.id },
            });
        }}
        onClose={() => setBooking(false)}
      />
    </Screen>
  );
}

/** Studio Pro: how the agency's creators have performed across every campaign. */
function AgencyScorecard({ agency }: { agency: Agency }) {
  const { state } = useStore();
  const sc = agencyScorecard(state, agency.id);
  if (!sc.published) {
    return (
      <Card testID="agency-scorecard">
        <Text style={type.body}>
          No published posts yet. The scorecard fills in as their creators’ posts go live.
        </Text>
        <Text style={[type.small, { marginTop: 4 }]}>
          {sc.bookings} {sc.bookings === 1 ? 'booking' : 'bookings'} so far · {inr(sc.cost)}{' '}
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
    { value: `${sc.booked}/${sc.creators}`, label: 'creators booked' },
    { value: groupIndian(sc.visits), label: 'café visits from codes' },
    { value: `₹${compactIndian(sc.sales)}`, label: 'in bills from codes' },
    { value: `₹${compactIndian(sc.cost)}`, label: 'spent so far' },
  ];
  return (
    <View testID="agency-scorecard">
      <View style={s.grid}>
        {tiles.map((t) => (
          <View key={t.label} style={s.tile}>
            <Text style={s.value} numberOfLines={1} adjustsFontSizeToFit>
              {t.value}
            </Text>
            <Text style={type.tiny}>{t.label}</Text>
          </View>
        ))}
      </View>
      {sc.onTimeRate === 100 ? (
        <Notice
          tone="green"
          icon="thumbs-up-outline"
          title="Delivers on time"
          body={`Every post booked through ${agency.name} went live on time${sc.visits ? `, and their codes brought ${sc.visits} café visits` : ''}.`}
        />
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  link: { color: colors.primary, fontWeight: '700', fontSize: 16 },
  rosterRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 10, paddingVertical: 12 },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.accent },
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
