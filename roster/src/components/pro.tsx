// Studio Pro: the badge, the locked-feature card and the upgrade prompt.
import Ionicons from '@expo/vector-icons/Ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { router, type Href } from 'expo-router';
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { groupIndian } from '../lib/format';
import { PLANS } from '../store/plans';
import { isPro } from '../store/selectors';
import { useStore } from '../store/store';
import { colors, radius, space, type } from '../theme';
import { showDialog } from './dialog';

export const PRO_GRADIENT = ['#F2A33A', '#D9730D'] as const;

export function useIsPro(): boolean {
  const { state } = useStore();
  return isPro(state);
}

export function ProBadge({
  label = 'PRO',
  style,
}: {
  label?: string;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <LinearGradient
      colors={PRO_GRADIENT}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={[s.badge, style]}
    >
      <Ionicons name="diamond" size={10} color={colors.white} />
      <Text style={s.badgeText}>{label}</Text>
    </LinearGradient>
  );
}

export const goToPro = () => router.push('/pro' as Href);

/** Explains that a feature needs Studio Pro and offers the plan page. `feature` reads mid-sentence, e.g. "creator codes". */
export function askForPro(feature: string) {
  showDialog({
    title: `Unlock ${feature}`,
    body: `This is part of Studio Pro: ₹${groupIndian(PLANS.pro.price)} a month per brand workspace, with everything in Studio Monthly included.`,
    actions: [
      { label: 'Not now', style: 'cancel' },
      { label: 'See Studio Pro', style: 'primary', onPress: goToPro },
    ],
  });
}

/** Stands in for a Studio Pro section until the workspace upgrades. */
export function ProLock({
  title,
  body,
  icon = 'lock-closed',
  testID,
  onPress = goToPro,
  link = 'See Studio Pro ›',
}: {
  title: string;
  body: string;
  icon?: React.ComponentProps<typeof Ionicons>['name'];
  testID?: string;
  onPress?: () => void;
  link?: string;
}) {
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${title}. Studio Pro. See plan`}
      style={({ pressed }) => [s.lock, pressed && { opacity: 0.85 }]}
    >
      <View style={s.lockIcon}>
        <Ionicons name={icon} size={20} color={colors.saffronText} />
      </View>
      <View style={{ flex: 1 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <Text style={[type.h3, { flexShrink: 1 }]}>{title}</Text>
          <ProBadge />
        </View>
        <Text style={[type.small, { marginTop: 3, color: colors.text }]}>{body}</Text>
        <Text style={s.lockLink}>{link}</Text>
      </View>
    </Pressable>
  );
}

/** A one-line locked control, shaped like a toggle row, that explains the Pro feature on tap. */
export function ProRow({
  icon,
  label,
  description,
  feature,
  testID,
}: {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  label: string;
  description?: string;
  /** Name used in the upgrade prompt, e.g. "deadline reminders". */
  feature: string;
  testID?: string;
}) {
  return (
    <Pressable
      testID={testID}
      onPress={() => askForPro(feature)}
      accessibilityRole="button"
      accessibilityLabel={`${label}. Studio Pro`}
      style={({ pressed }) => [s.row, pressed && { opacity: 0.8 }]}
    >
      <Ionicons name={icon} size={20} color={colors.textMuted} style={{ marginRight: 10 }} />
      <View style={{ flex: 1 }}>
        <Text style={[type.body, { color: colors.textMuted }]}>{label}</Text>
        {description ? <Text style={type.tiny}>{description}</Text> : null}
      </View>
      <Ionicons
        name="lock-closed"
        size={14}
        color={colors.saffronText}
        style={{ marginRight: 6 }}
      />
      <ProBadge />
    </Pressable>
  );
}

const s = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFF8EC',
    borderRadius: radius.md,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: '#EBC48D',
    paddingHorizontal: 14,
    paddingVertical: 11,
    marginBottom: space.md,
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 3,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: radius.pill,
  },
  badgeText: { color: colors.white, fontSize: 11, fontWeight: '900', letterSpacing: 0.6 },
  lock: {
    flexDirection: 'row',
    gap: 12,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: '#EBC48D',
    backgroundColor: '#FFF8EC',
    borderRadius: radius.lg,
    padding: space.lg,
    marginBottom: space.sm,
  },
  lockIcon: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: colors.saffronSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lockLink: { color: colors.saffronText, fontWeight: '800', fontSize: 14, marginTop: 8 },
});
