// Compare agencies: their rosters' fit for the business, fees and track record, best first.
import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { AgencyMark, agencyCheckHref } from '../../../components/agency';
import { BackRow, Screen } from '../../../components/chrome';
import { FitPill, FitScore } from '../../../components/fit';
import { Card, Chip, Notice, Title } from '../../../components/ui';
import { compactIndian, inr } from '../../../lib/format';
import { agencyReport, type AgencyReport } from '../../../store/agencies';
import { agenciesOf } from '../../../store/selectors';
import { useNow, useStore } from '../../../store/store';
import { colors, radius, space, type } from '../../../theme';

export default function CompareAgencies() {
  const { state } = useStore();
  const now = useNow();
  const all = agenciesOf(state);
  // Opened from the Guide with the agencies it compared, else the first three.
  const { ids } = useLocalSearchParams<{ ids?: string }>();
  const [picked, setPicked] = useState<string[]>(() => {
    const asked = (ids ?? '').split(',').filter((id) => all.some((a) => a.id === id));
    return asked.length >= 2 ? asked.slice(0, 3) : all.slice(0, 3).map((a) => a.id);
  });
  const reports = picked
    .map((id) => agencyReport(state, id, now))
    .filter((r): r is AgencyReport => !!r)
    .sort((a, b) => b.score - a.score);
  const best = reports[0];

  function toggle(id: string) {
    setPicked((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id].slice(-3)));
  }

  const rows: { label: string; value: (r: AgencyReport) => string }[] = [
    { label: 'Creators who fit you', value: (r) => `${r.goodFits.length} of ${r.checked.length}` },
    {
      label: `Followers in ${best?.area ?? 'your area'}`,
      value: (r) => compactIndian(r.localFollowers),
    },
    { label: 'Flagged creators', value: (r) => String(r.flagged.length) },
    { label: 'Agency fee', value: (r) => `${r.agency.feePercent}%` },
    {
      label: 'Booked with you',
      value: (r) =>
        r.withYou.bookings
          ? `${r.withYou.bookings} · ${r.withYou.published ? `${r.withYou.onTime}/${r.withYou.published} on time` : 'none live yet'}`
          : 'Never',
    },
    { label: 'Spent with them', value: (r) => (r.withYou.cost ? inr(r.withYou.cost) : '—') },
  ];

  return (
    <Screen tab="agencies">
      <BackRow
        label="Agencies"
        icon={<Ionicons name="business-outline" size={18} color={colors.text} />}
      />
      <Title>Compare agencies</Title>
      <Text style={[type.small, { marginTop: -6, marginBottom: space.md }]}>
        Pick up to three. Each is judged by the creators on its roster.
      </Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 8, marginBottom: space.md }}>
        {all.map((a) => (
          <Chip
            key={a.id}
            testID={`compare-pick-${a.id}`}
            label={a.name}
            tone="green"
            active={picked.includes(a.id)}
            onPress={() => toggle(a.id)}
          />
        ))}
      </View>

      {best && reports.length >= 2 ? (
        <Notice
          tone="green"
          icon="trophy-outline"
          title={`${best.agency.name} looks best for ${best.brandName}`}
          body={best.pick?.text ?? best.reasons[0] ?? ''}
        />
      ) : (
        <Notice icon="information-circle-outline" title="Pick at least two agencies" body="" />
      )}

      {reports.map((r, i) => (
        <Card
          key={r.agency.id}
          testID={`compare-${r.agency.id}`}
          onPress={() => router.push(agencyCheckHref(r.agency.id))}
          style={[s.card, i === 0 && reports.length >= 2 && { borderColor: colors.success }]}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <AgencyMark agency={r.agency} size={44} />
            <View style={{ flex: 1 }}>
              <Text style={type.h3} numberOfLines={1}>
                {r.agency.name}
              </Text>
              <View style={{ flexDirection: 'row', marginTop: 3 }}>
                <FitPill label={r.label} tone={r.tone} />
              </View>
            </View>
            <FitScore score={r.score} tone={r.tone} size={52} />
          </View>
          <View style={{ marginTop: 10 }}>
            {rows.map((row) => (
              <View key={row.label} style={s.row}>
                <Text style={[type.small, { flex: 1 }]}>{row.label}</Text>
                <Text style={[type.small, { color: colors.text, fontWeight: '700' }]}>
                  {row.value(r)}
                </Text>
              </View>
            ))}
          </View>
          {r.risks[0] ? (
            <View style={{ flexDirection: 'row', gap: 6, marginTop: 8 }}>
              <Ionicons
                name="alert-circle-outline"
                size={15}
                color={colors.pro}
                style={{ marginTop: 2 }}
              />
              <Text style={[type.small, { flex: 1, color: colors.text }]} numberOfLines={2}>
                {r.risks[0]}
              </Text>
            </View>
          ) : null}
        </Card>
      ))}
    </Screen>
  );
}

const s = StyleSheet.create({
  card: {
    marginBottom: space.md,
    borderWidth: 2,
    borderColor: colors.border,
    borderRadius: radius.md,
  },
  row: {
    flexDirection: 'row',
    paddingVertical: 5,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
});
