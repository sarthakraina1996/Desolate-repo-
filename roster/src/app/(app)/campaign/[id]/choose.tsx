// Book creators for a campaign through an agency: choose the agency, pick creators from its roster,
// then record each booking's fee, deliverable, gift and deadline.
import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { AgencyMark, AgencyRow } from '../../../../components/agency';
import { BackRow, Screen } from '../../../../components/chrome';
import { FitPill } from '../../../../components/fit';
import { Avatar, Button, EmptyState, Notice, Title } from '../../../../components/ui';
import { compactIndian } from '../../../../lib/format';
import { agencyReport } from '../../../../store/agencies';
import { agenciesOf, agencyById, collabsForCampaign, rosterOf } from '../../../../store/selectors';
import { useNow, useStore } from '../../../../store/store';
import { colors, space, type } from '../../../../theme';

export default function BookThroughAgency() {
  const params = useLocalSearchParams<{ id: string; agency?: string; pick?: string }>();
  const { state, actions } = useStore();
  const now = useNow();
  const [agencyId, setAgencyId] = useState<string | undefined>(
    agencyById(state, params.agency)?.id,
  );
  const [picked, setPicked] = useState<string[]>(() =>
    (params.pick ?? '').split(',').filter((x) => state.creators.some((c) => c.id === x)),
  );
  const campaign = state.campaigns.find((c) => c.id === params.id);

  if (!campaign) {
    return (
      <Screen tab="campaigns">
        <BackRow />
        <EmptyState icon="megaphone-outline" title="Campaign not found" />
      </Screen>
    );
  }

  const already = new Set(collabsForCampaign(state, campaign.id).map((c) => c.creatorId));
  const agency = agencyById(state, agencyId);
  const report = agency ? agencyReport(state, agency.id, now) : null;

  function toggle(cid: string) {
    setPicked((p) => (p.includes(cid) ? p.filter((x) => x !== cid) : [...p, cid]));
  }

  function book() {
    if (!campaign || !picked.length) return;
    const ids = actions.addCreatorsToCampaign(campaign.id, picked);
    const [first, ...rest] = ids;
    router.replace({
      pathname: '/collab/[id]/agreement',
      params: { id: first, queue: rest.join(','), flow: 'wizard' },
    });
  }

  const back = (
    <BackRow
      label={campaign.name}
      icon={<Ionicons name="megaphone-outline" size={18} color={colors.text} />}
    />
  );

  // Step 1: which agency.
  if (!agency) {
    return (
      <Screen tab="campaigns">
        {back}
        <Title>Book through an agency</Title>
        <Text style={[type.small, { marginTop: -6, marginBottom: space.md }]}>
          Choose the agency, then the creators from its roster for {campaign.name}.
        </Text>
        {agenciesOf(state).map((a) => {
          const r = agencyReport(state, a.id, now);
          const roster = rosterOf(state, a.id);
          return (
            <AgencyRow
              key={a.id}
              testID={`book-agency-${a.id}`}
              agency={a}
              creators={roster.length}
              followers={roster.reduce((t, c) => t + (c.followers ?? 0), 0)}
              onPress={() => {
                setAgencyId(a.id);
                setPicked([]);
              }}
              right={r ? <FitPill label={r.label} tone={r.tone} /> : undefined}
            />
          );
        })}
        <Button
          testID="book-new-agency"
          variant="secondary"
          icon="add"
          label="Add another agency"
          onPress={() => router.push('/agency/new')}
        />
      </Screen>
    );
  }

  // Step 2: which creators from its roster.
  const flagged = new Set(report?.flagged.map((f) => f.report.handle) ?? []);
  return (
    <Screen
      tab="campaigns"
      footer={
        <Button
          testID="add-picked"
          label={
            picked.length
              ? `Book ${picked.length} creator${picked.length > 1 ? 's' : ''} through ${agency.name}`
              : 'Select creators from the roster'
          }
          disabled={!picked.length}
          onPress={book}
        />
      }
    >
      {back}
      <Title>Book through an agency</Title>
      <Pressable
        testID="change-agency"
        onPress={() => (params.agency ? router.back() : setAgencyId(undefined))}
        style={s.agency}
      >
        <AgencyMark agency={agency} size={44} />
        <View style={{ flex: 1 }}>
          <Text style={type.h3} numberOfLines={1}>
            {agency.name}
          </Text>
          <Text style={type.small} numberOfLines={1}>
            {agency.contact.name} · quotes include a {agency.feePercent}% fee
          </Text>
        </View>
        <Text style={s.change}>Change</Text>
      </Pressable>
      {report ? (
        <Pressable
          onPress={() => router.push(`/agency/${agency.id}/check` as Href)}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: space.md }}
        >
          <FitPill label={report.label} tone={report.tone} />
          <Text style={[type.small, { flex: 1 }]} numberOfLines={1}>
            {report.goodFits.length} of {report.checked.length} creators fit you · see the check
          </Text>
        </Pressable>
      ) : null}
      {report?.roster.length ? (
        report.roster.map(({ creator: c, report: r }) => {
          const isIn = already.has(c.id);
          const on = picked.includes(c.id);
          const risky = !!r && flagged.has(r.handle);
          return (
            <Pressable
              key={c.id}
              testID={`pick-${c.id}`}
              disabled={isIn}
              onPress={() => toggle(c.id)}
              style={[s.row, isIn && { opacity: 0.55 }]}
            >
              <Avatar name={c.name} avatar={c.avatar} size={56} />
              <View style={{ flex: 1, marginLeft: 14 }}>
                <Text style={[type.h3, { fontSize: 18, fontWeight: '800' }]}>{c.name}</Text>
                <Text style={[type.small, { color: colors.textMuted }]} numberOfLines={1}>
                  {isIn
                    ? 'Already in this campaign'
                    : `${c.niche} · ${c.city}${c.followers ? ` · ${compactIndian(c.followers)}` : ''}`}
                </Text>
                {r ? (
                  <View
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 }}
                  >
                    <FitPill label={r.fit.label} tone={r.fit.tone} />
                    {risky ? (
                      <Text style={[type.tiny, { color: colors.danger }]}>
                        Followers look bought
                      </Text>
                    ) : null}
                  </View>
                ) : null}
              </View>
              <View
                style={[
                  s.box,
                  (on || isIn) && { backgroundColor: colors.primary, borderColor: colors.primary },
                ]}
              >
                {on || isIn ? <Ionicons name="checkmark" size={22} color={colors.white} /> : null}
              </View>
            </Pressable>
          );
        })
      ) : (
        <Notice
          icon="people-outline"
          title="No creators on this roster yet"
          body="Add the creators the agency pitched to you from the agency’s page."
        />
      )}
      <Text style={[type.small, { marginTop: space.md }]}>
        Next, you record each booking: the agency’s quote, deliverable, gift and deadline.
      </Text>
    </Screen>
  );
}

const s = StyleSheet.create({
  agency: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 14,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: space.sm,
  },
  change: { color: colors.primary, fontWeight: '800', fontSize: 15 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.borderStrong,
  },
  box: {
    width: 32,
    height: 32,
    borderRadius: 7,
    borderWidth: 2,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
