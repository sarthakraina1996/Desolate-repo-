// Agency pieces: the agency's mark, its row in lists, and its fit for the business at a glance.
import Ionicons from '@expo/vector-icons/Ionicons';
import { router, type Href } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { compactIndian } from '../lib/format';
import type { AgencyReport } from '../store/agencies';
import type { Agency } from '../store/types';
import { colors, radius, type } from '../theme';
import { FIT_COLORS, FitPill, FitScore } from './fit';

const MARKS = [
  { bg: '#ECEBFE', fg: '#3A2FC4' },
  { bg: '#E2EEFF', fg: '#0753C2' },
  { bg: '#DCF5E5', fg: '#166534' },
  { bg: '#FFF6E5', fg: '#9A5A05' },
  { bg: '#F6E8FF', fg: '#7A2BB8' },
];

export const agencyHref = (id: string) => `/agency/${id}` as Href;
export const agencyCheckHref = (id: string) => `/agency/${id}/check` as Href;

/** Initials on a rounded square, so agencies never look like people. */
export function AgencyMark({
  agency,
  size = 48,
}: {
  agency: Pick<Agency, 'id' | 'name'>;
  size?: number;
}) {
  const n = [...agency.id].reduce((t, ch) => t + ch.charCodeAt(0), 0) % MARKS.length;
  const words = agency.name.replace(/&/g, ' ').split(/\s+/).filter(Boolean);
  const initials = (
    words.length > 1 ? words[0][0] + words[1][0] : agency.name.slice(0, 2)
  ).toUpperCase();
  return (
    <View
      accessibilityLabel={agency.name}
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.28,
        backgroundColor: MARKS[n].bg,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Text
        style={{
          fontSize: size * 0.36,
          fontWeight: '900',
          color: MARKS[n].fg,
          letterSpacing: -0.5,
        }}
      >
        {initials}
      </Text>
    </View>
  );
}

/** One agency in a list: mark, name, where and what, roster size and reach. */
export function AgencyRow({
  agency,
  creators,
  followers,
  extra,
  testID,
  onPress,
  right,
}: {
  agency: Agency;
  creators: number;
  followers: number;
  extra?: string;
  testID?: string;
  onPress?: () => void;
  right?: React.ReactNode;
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={agency.name}
      onPress={onPress ?? (() => router.push(agencyHref(agency.id)))}
      style={({ pressed }) => [s.row, pressed && { backgroundColor: colors.surfaceAlt }]}
    >
      <AgencyMark agency={agency} size={58} />
      <View style={{ flex: 1, marginLeft: 14 }}>
        <Text style={[type.h3, { fontSize: 18, fontWeight: '800' }]} numberOfLines={1}>
          {agency.name}
        </Text>
        <Text style={[type.small, { color: colors.textMuted }]} numberOfLines={1}>
          {agency.specialities.join(', ')} · {agency.city}
        </Text>
        <Text style={type.tiny} numberOfLines={1}>
          {creators} {creators === 1 ? 'creator' : 'creators'} · {compactIndian(followers)}{' '}
          followers · {agency.feePercent}% fee{extra ? ` · ${extra}` : ''}
        </Text>
      </View>
      {right ?? <Ionicons name="chevron-forward" size={22} color={colors.text} />}
    </Pressable>
  );
}

/** The agency's fit for the business at a glance; opens the full check. */
export function AgencyFitCard({
  report,
  testID,
  onPress,
}: {
  report: AgencyReport;
  testID?: string;
  onPress?: () => void;
}) {
  const c = FIT_COLORS[report.tone];
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={`${report.agency.name}, ${report.score} out of 100, ${report.label}. Open the full check.`}
      onPress={onPress ?? (() => router.push(agencyCheckHref(report.agency.id)))}
      style={({ pressed }) => [s.card, { borderColor: c.bg }, pressed && { opacity: 0.85 }]}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <FitScore score={report.score} tone={report.tone} size={54} />
        <View style={{ flex: 1 }}>
          <Text style={type.h3} numberOfLines={1}>
            {report.agency.name}
          </Text>
          <Text style={type.small} numberOfLines={1}>
            {report.goodFits.length} of {report.checked.length} creators fit {report.brandName}
          </Text>
          <View style={{ flexDirection: 'row', marginTop: 4 }}>
            <FitPill label={report.label} tone={report.tone} />
          </View>
        </View>
      </View>
      <View style={{ marginTop: 10, gap: 5 }}>
        {report.reasons.slice(0, 2).map((r) => (
          <View key={r} style={s.line}>
            <Ionicons name="checkmark" size={15} color={colors.success} style={{ marginTop: 2 }} />
            <Text style={[type.small, { flex: 1, color: colors.text }]} numberOfLines={2}>
              {r}
            </Text>
          </View>
        ))}
        {report.risks[0] ? (
          <View style={s.line}>
            <Ionicons
              name="alert-circle-outline"
              size={15}
              color={colors.pro}
              style={{ marginTop: 2 }}
            />
            <Text style={[type.small, { flex: 1, color: colors.text }]} numberOfLines={2}>
              {report.risks[0]}
            </Text>
          </View>
        ) : null}
      </View>
      <View style={s.more}>
        <Text style={s.moreText}>See the full agency check</Text>
        <Ionicons name="chevron-forward" size={15} color={colors.primary} />
      </View>
    </Pressable>
  );
}

const s = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: 14,
    marginBottom: 12,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 2,
    padding: 12,
    marginTop: 4,
  },
  line: { flexDirection: 'row', alignItems: 'flex-start', gap: 7 },
  more: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 10 },
  moreText: { color: colors.primary, fontWeight: '800', fontSize: 14 },
});
