// Agency check: is this agency right for the business? Every creator on its roster checked from
// their public profile, what to watch, and who to book.
import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { AgencyMark } from '../../../../components/agency';
import { GuideOrb } from '../../../../components/brand';
import { BackRow, Screen } from '../../../../components/chrome';
import { FitPill, FitScore, FIT_COLORS } from '../../../../components/fit';
import { Button, Card, EmptyState, Notice, SectionHeader } from '../../../../components/ui';
import { compactIndian, groupIndian } from '../../../../lib/format';
import { agencyReport } from '../../../../store/agencies';
import { agencyById } from '../../../../store/selectors';
import { reportHref, researchSourceNote } from '../../../../store/research';
import { useNow, useStore } from '../../../../store/store';
import { colors, radius, space, type } from '../../../../theme';

/** Agencies already checked this visit open straight away, without the steps. */
const seen = new Set<string>();

export default function AgencyCheck() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { state, actions } = useStore();
  const now = useNow();
  const [at] = useState(now);
  const agency = agencyById(state, id);
  const report = useMemo(
    () => (agency ? agencyReport(state, agency.id, at) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [agency?.id, at, state.business, state.creators, state.agencies],
  );
  const steps = agency
    ? [
        `Opening ${agency.name}’s roster…`,
        'Reading each creator’s public profile…',
        'Checking followers, audience and the brands they promote…',
        `Comparing with ${state.workspace.name}…`,
      ]
    : [];
  const [step, setStep] = useState(seen.has(String(id)) ? steps.length : 0);
  const digging = !!agency && step < steps.length;

  useEffect(() => {
    if (!digging) return;
    const t = setTimeout(() => setStep((n) => n + 1), 320);
    return () => clearTimeout(t);
  }, [digging, step]);

  useEffect(() => {
    if (digging || !report) return;
    seen.add(report.agency.id);
    actions.noteResearch({
      handle: `agency:${report.agency.id}`,
      name: report.agency.name,
      score: report.score,
      label: report.label,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [digging, report?.agency.id]);

  if (!agency || !report) {
    return (
      <Screen tab="agencies">
        <BackRow />
        <EmptyState icon="business-outline" title="Agency not found" />
      </Screen>
    );
  }

  const back = (
    <BackRow
      label={agency.name}
      icon={<Ionicons name="business-outline" size={18} color={colors.text} />}
    />
  );

  if (digging) {
    return (
      <Screen tab="agencies">
        {back}
        <View style={s.digging} testID="agency-digging">
          <GuideOrb size={44} />
          <Text style={[type.h2, { marginTop: space.md, textAlign: 'center' }]}>
            Checking {agency.name}
          </Text>
          <View style={{ marginTop: space.lg, alignSelf: 'stretch', gap: 10 }}>
            {steps.map((t, i) => (
              <View key={t} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                {i < step ? (
                  <Ionicons name="checkmark-circle" size={20} color={colors.success} />
                ) : i === step ? (
                  <ActivityIndicator size="small" color={colors.primary} />
                ) : (
                  <Ionicons name="ellipse-outline" size={20} color={colors.textFaint} />
                )}
                <Text
                  style={[
                    type.body,
                    { color: i <= step ? colors.text : colors.textFaint, flex: 1 },
                  ]}
                >
                  {t}
                </Text>
              </View>
            ))}
          </View>
        </View>
      </Screen>
    );
  }

  const c = FIT_COLORS[report.tone];
  const pickIds = report.roster
    .filter((x) => report.pick?.names.includes(x.creator.name))
    .map((x) => x.creator.id);

  return (
    <Screen
      tab="agencies"
      footer={
        report.pick ? (
          <Button
            testID="check-book"
            label={`Book ${report.pick.names.length === 1 ? report.pick.names[0] : 'these creators'}`}
            icon="add"
            onPress={() => {
              const camp = state.campaigns.find((x) => x.endDate >= now);
              if (camp)
                router.push({
                  pathname: '/campaign/[id]/choose',
                  params: { id: camp.id, agency: agency.id, pick: pickIds.join(',') },
                });
              else router.push('/campaign/new');
            }}
          />
        ) : undefined
      }
    >
      {back}
      <View testID="agency-check" style={[s.hero, { backgroundColor: c.bg }]}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
          <AgencyMark agency={agency} size={56} />
          <View style={{ flex: 1 }}>
            <Text style={type.h2} numberOfLines={2}>
              {agency.name}
            </Text>
            <Text style={type.small}>
              {report.roster.length} creators · {agency.feePercent}% fee · {agency.city}
            </Text>
          </View>
          <FitScore testID="agency-score" score={report.score} tone={report.tone} size={66} />
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 12 }}>
          <FitPill label={report.label} tone={report.tone} />
          <Text style={[type.small, { color: c.fg, flex: 1 }]}>for {report.brandName}</Text>
        </View>
      </View>

      <View style={s.stats}>
        {[
          { v: `${report.goodFits.length}/${report.checked.length}`, l: 'creators fit you' },
          { v: compactIndian(report.localFollowers), l: `followers in ${report.area}` },
          { v: String(report.flagged.length), l: 'flagged creators' },
          { v: groupIndian(report.withYou.bookings), l: 'past bookings' },
        ].map((t) => (
          <View key={t.l} style={s.stat}>
            <Text style={s.statValue}>{t.v}</Text>
            <Text style={type.tiny}>{t.l}</Text>
          </View>
        ))}
      </View>

      {report.pick ? (
        <Notice tone="green" icon="sparkles" title="Who to book" body={report.pick.text} />
      ) : (
        <Notice
          icon="alert-circle-outline"
          title="No good fit on this roster"
          body="Ask the agency for other creators, or check another agency."
        />
      )}

      {report.reasons.length ? (
        <>
          <SectionHeader title="Why" />
          <Card testID="check-reasons">
            {report.reasons.map((r) => (
              <Line key={r} icon="checkmark" color={colors.success} text={r} />
            ))}
          </Card>
        </>
      ) : null}
      {report.risks.length ? (
        <>
          <SectionHeader title="Watch" />
          <Card testID="check-risks">
            {report.risks.map((r) => (
              <Line key={r} icon="alert-circle-outline" color={colors.pro} text={r} />
            ))}
          </Card>
        </>
      ) : null}

      <SectionHeader title="Every creator on the roster" />
      {report.roster.map(({ creator, report: r }) => (
        <Card
          key={creator.id}
          testID={`check-creator-${creator.id}`}
          onPress={() => router.push((r ? reportHref(r.handle) : `/creator/${creator.id}`) as Href)}
          style={s.row}
        >
          {r ? (
            <FitScore score={r.fit.score} tone={r.fit.tone} size={46} />
          ) : (
            <View style={s.noScore}>
              <Ionicons name="help" size={20} color={colors.textMuted} />
            </View>
          )}
          <View style={{ flex: 1, marginLeft: 12 }}>
            <Text style={type.h3} numberOfLines={1}>
              {creator.name}
            </Text>
            <Text style={type.small} numberOfLines={1}>
              {creator.handle} · {compactIndian(r?.followers ?? creator.followers ?? 0)} followers
              {r ? ` · ${r.audience.local}% in ${r.audience.area}` : ''}
            </Text>
            {r ? (
              <Text style={[type.small, { color: colors.text }]} numberOfLines={2}>
                {r.fit.label === 'Not a fit' || r.fit.label === 'Maybe'
                  ? (r.fit.risks[0] ?? r.fit.label).split('. ')[0]
                  : (r.fit.reasons[0] ?? r.fit.label).split('. ')[0]}
              </Text>
            ) : (
              <Text style={type.small}>No public profile to check yet</Text>
            )}
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.text} />
        </Card>
      ))}

      <SectionHeader title="Before you book" />
      <Card>
        {report.checks.map((t) => (
          <Line key={t} icon="help-circle-outline" color={colors.accent} text={t} />
        ))}
      </Card>
      <Text style={[type.tiny, { marginTop: space.md }]}>{researchSourceNote()}</Text>
    </Screen>
  );
}

function Line({
  icon,
  color,
  text,
}: {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  color: string;
  text: string;
}) {
  return (
    <View style={{ flexDirection: 'row', gap: 8, paddingVertical: 4 }}>
      <Ionicons name={icon} size={17} color={color} style={{ marginTop: 2 }} />
      <Text style={[type.body, { flex: 1 }]}>{text}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  digging: { alignItems: 'center', paddingVertical: space.xxl, paddingHorizontal: space.lg },
  hero: { borderRadius: radius.lg, padding: space.lg, marginTop: space.sm },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginVertical: space.md },
  stat: {
    flexBasis: '46%',
    flexGrow: 1,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: 10,
  },
  statValue: { fontSize: 22, fontWeight: '800', color: colors.primary },
  row: { flexDirection: 'row', alignItems: 'center', marginBottom: 10, paddingVertical: 12 },
  noScore: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: colors.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
