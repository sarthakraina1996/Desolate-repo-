// Creator research pieces: the fit score, the reasons behind it, and the compact fit card used on
// a creator's profile and under Guide answers.
import Ionicons from '@expo/vector-icons/Ionicons';
import { router, type Href } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import {
  reportHref,
  type FitFactor,
  type FitLabel,
  type FitSummary,
  type FitTone,
} from '../store/research';
import { colors, radius, type } from '../theme';

export const FIT_COLORS: Record<FitTone, { fg: string; bg: string; solid: string }> = {
  green: { fg: colors.successText, bg: colors.successSoft, solid: colors.success },
  blue: { fg: colors.accentText, bg: colors.accentSoft, solid: colors.accent },
  amber: { fg: colors.proText, bg: colors.proSoft, solid: colors.pro },
  red: { fg: colors.danger, bg: colors.dangerSoft, solid: colors.danger },
};

const FACTOR_COLOR: Record<FitFactor['tone'], string> = {
  good: colors.success,
  ok: colors.pro,
  bad: colors.danger,
};

/** The score in a ring in the verdict's colour. */
export function FitScore({
  score,
  tone,
  size = 64,
  testID,
}: {
  score: number;
  tone: FitTone;
  size?: number;
  testID?: string;
}) {
  const c = FIT_COLORS[tone];
  return (
    <View
      testID={testID}
      accessibilityLabel={`Fit score ${score} out of 100`}
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        borderWidth: Math.max(3, Math.round(size * 0.085)),
        borderColor: c.solid,
        backgroundColor: c.bg,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Text style={{ fontSize: size * 0.36, fontWeight: '900', color: c.fg, letterSpacing: -0.6 }}>
        {score}
      </Text>
      {size >= 56 ? (
        <Text style={{ fontSize: size * 0.13, fontWeight: '700', color: c.fg, marginTop: -2 }}>
          /100
        </Text>
      ) : null}
    </View>
  );
}

export function FitPill({ label, tone }: { label: FitLabel; tone: FitTone }) {
  const c = FIT_COLORS[tone];
  return (
    <View style={[s.pill, { backgroundColor: c.bg }]}>
      <Text style={[s.pillText, { color: c.fg }]}>{label}</Text>
    </View>
  );
}

/** One reason behind the score: a bar and what it's based on. */
export function FactorRow({ factor: f }: { factor: FitFactor }) {
  return (
    <View style={s.factor} testID={`research-factor-${f.id}`}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Ionicons
          name={
            f.tone === 'good'
              ? 'checkmark-circle'
              : f.tone === 'ok'
                ? 'alert-circle'
                : 'close-circle'
          }
          size={18}
          color={FACTOR_COLOR[f.tone]}
        />
        <Text style={[type.label, { flex: 1 }]}>{f.label}</Text>
        <Text style={[type.small, { fontWeight: '800', color: colors.text }]}>{f.score}</Text>
      </View>
      <View style={s.track}>
        <View
          style={[
            s.fill,
            { width: `${Math.max(4, f.score)}%`, backgroundColor: FACTOR_COLOR[f.tone] },
          ]}
        />
      </View>
      <Text style={[type.small, { marginTop: 4 }]}>{f.detail}</Text>
    </View>
  );
}

/** A horizontal bar with a label and a value, for audience splits. */
export function ShareBar({
  label,
  value,
  max = 100,
  highlight,
  suffix = '%',
}: {
  label: string;
  value: number;
  max?: number;
  highlight?: boolean;
  suffix?: string;
}) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 6 }}>
      <Text style={[type.small, { width: 86, color: colors.text }]} numberOfLines={1}>
        {label}
      </Text>
      <View style={[s.track, { flex: 1, marginTop: 0 }]}>
        <View
          style={[
            s.fill,
            {
              width: `${Math.max(2, Math.min(100, (value / max) * 100))}%`,
              backgroundColor: highlight ? colors.primary : colors.borderStrong,
            },
          ]}
        />
      </View>
      <Text style={[type.small, { width: 40, textAlign: 'right', color: colors.text }]}>
        {value}
        {suffix}
      </Text>
    </View>
  );
}

/** A creator's fit at a glance; opens the full report. */
export function FitCard({
  fit,
  brandName,
  testID,
  onPress,
}: {
  fit: FitSummary;
  brandName?: string;
  testID?: string;
  onPress?: () => void;
}) {
  const c = FIT_COLORS[fit.tone];
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={`${fit.name}, ${fit.score} out of 100, ${fit.label}. Open the full report.`}
      onPress={onPress ?? (() => router.push(reportHref(fit.handle) as Href))}
      style={({ pressed }) => [s.card, { borderColor: c.bg }, pressed && { opacity: 0.85 }]}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <FitScore score={fit.score} tone={fit.tone} size={54} />
        <View style={{ flex: 1 }}>
          <Text style={type.h3} numberOfLines={1}>
            {fit.name}
          </Text>
          <Text style={type.small} numberOfLines={1}>
            {fit.handle}
            {brandName ? ` · fit for ${brandName}` : ''}
          </Text>
          <View style={{ flexDirection: 'row', marginTop: 4 }}>
            <FitPill label={fit.label} tone={fit.tone} />
          </View>
        </View>
      </View>
      <View style={{ marginTop: 10, gap: 5 }}>
        {fit.reasons.map((r) => (
          <View key={r} style={s.line}>
            <Ionicons name="checkmark" size={15} color={colors.success} style={{ marginTop: 2 }} />
            <Text style={[type.small, { flex: 1, color: colors.text }]} numberOfLines={2}>
              {r.split('. ')[0]}
            </Text>
          </View>
        ))}
        {fit.risk ? (
          <View style={s.line}>
            <Ionicons
              name="alert-circle-outline"
              size={15}
              color={colors.pro}
              style={{ marginTop: 2 }}
            />
            <Text style={[type.small, { flex: 1, color: colors.text }]} numberOfLines={2}>
              {fit.risk.split('. ')[0]}
            </Text>
          </View>
        ) : null}
      </View>
      <View style={s.more}>
        <Text style={s.moreText}>See full report</Text>
        <Ionicons name="chevron-forward" size={15} color={colors.primary} />
      </View>
    </Pressable>
  );
}

const s = StyleSheet.create({
  pill: { borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 3 },
  pillText: { fontSize: 12.5, fontWeight: '800' },
  factor: {
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  track: {
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.surfaceAlt,
    overflow: 'hidden',
    marginTop: 6,
  },
  fill: { height: 8, borderRadius: 4 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 2,
    padding: 12,
    marginTop: 10,
  },
  line: { flexDirection: 'row', alignItems: 'flex-start', gap: 7 },
  more: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 10 },
  moreText: { color: colors.primary, fontWeight: '800', fontSize: 14 },
});
