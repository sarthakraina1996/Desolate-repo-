// Shared building blocks that keep every Collavue screen consistent with the design.
import Ionicons from '@expo/vector-icons/Ionicons';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import React from 'react';
import {
  Image,
  Animated,
  BackHandler,
  Platform,
  Pressable,
  ScrollView,
  StyleProp,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TextInputProps,
  TextStyle,
  View,
  ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { initials } from '../lib/format';
import { Portal } from './portal';
import { avatars, type AvatarKey } from '../lib/images';
import { STAGE_LABEL, type Channel, type Stage } from '../store/types';
import { colors, radius, space, type } from '../theme';

export type IconName = React.ComponentProps<typeof Ionicons>['name'];

/**
 * The knob colour of a switch that is on. Phones use `thumbColor` for both states; the web
 * build has its own prop for the on state and would otherwise show its default teal.
 */
export function onThumb(color: string): object {
  return Platform.OS === 'web' ? { activeThumbColor: color } : {};
}
export function Icon({
  name,
  size = 20,
  color = colors.text,
}: {
  name: IconName;
  size?: number;
  color?: string;
}) {
  return <Ionicons name={name} size={size} color={color} />;
}

export function TruckIcon({ size = 20, color = colors.text }: { size?: number; color?: string }) {
  return <MaterialCommunityIcons name="truck-outline" size={size} color={color} />;
}

export function Title({
  children,
  style,
}: {
  children: React.ReactNode;
  style?: StyleProp<TextStyle>;
}) {
  return (
    <Text
      style={[type.title, { marginTop: space.sm, marginBottom: space.md }, style]}
      accessibilityRole="header"
    >
      {children}
    </Text>
  );
}

export function SectionHeader({ title, action }: { title: string; action?: React.ReactNode }) {
  return (
    <View style={styles.sectionHeader}>
      <Text style={type.h2}>{title}</Text>
      {action}
    </View>
  );
}

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'accent' | 'pro';

export function Button({
  label,
  onPress,
  icon,
  variant = 'primary',
  disabled,
  small,
  style,
  testID,
}: {
  label: string;
  onPress?: () => void;
  icon?: IconName;
  variant?: ButtonVariant;
  disabled?: boolean;
  small?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const palette: Record<ButtonVariant, { bg: string; fg: string; border: string }> = {
    primary: { bg: colors.primary, fg: colors.white, border: colors.primary },
    secondary: { bg: 'transparent', fg: colors.primary, border: colors.primary },
    ghost: { bg: colors.surfaceAlt, fg: colors.text, border: colors.surfaceAlt },
    danger: { bg: 'transparent', fg: colors.danger, border: colors.danger },
    accent: { bg: colors.accent, fg: colors.white, border: colors.accent },
    pro: { bg: colors.pro, fg: colors.white, border: colors.pro },
  };
  const p = palette[variant];
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        small && styles.buttonSmall,
        {
          backgroundColor: p.bg,
          borderColor: p.border,
          opacity: disabled ? 0.45 : pressed ? 0.85 : 1,
        },
        style,
      ]}
    >
      {icon ? <Ionicons name={icon} size={small ? 16 : 20} color={p.fg} /> : null}
      <Text style={[styles.buttonText, small && styles.buttonTextSmall, { color: p.fg }]}>
        {label}
      </Text>
    </Pressable>
  );
}

export function Chip({
  label,
  active,
  onPress,
  icon,
  tone = 'accent',
  testID,
}: {
  label: string;
  active?: boolean;
  onPress?: () => void;
  icon?: React.ReactNode;
  /** `green` is the main selection colour (indigo); `accent` is the logo-blue highlight. */
  tone?: 'accent' | 'green';
  testID?: string;
}) {
  const activeBg = tone === 'green' ? colors.primary : colors.accent;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ selected: !!active }}
      onPress={onPress}
      style={[styles.chip, active && { backgroundColor: activeBg, borderColor: activeBg }]}
    >
      {icon}
      <Text style={[styles.chipText, active && { color: colors.white, fontWeight: '700' }]}>
        {label}
      </Text>
    </Pressable>
  );
}

export type PillTone = 'green' | 'accent' | 'violet' | 'grey' | 'red' | 'beige' | 'solidGreen';

export function Pill({
  label,
  tone = 'beige',
  icon,
}: {
  label: string;
  tone?: PillTone;
  icon?: IconName;
}) {
  const map: Record<PillTone, { bg: string; fg: string }> = {
    green: { bg: colors.successSoft, fg: colors.successText },
    accent: { bg: colors.accentSoft, fg: colors.accentText },
    violet: { bg: colors.primarySoft, fg: colors.primaryText },
    grey: { bg: '#ECEEF6', fg: colors.textMuted },
    red: { bg: colors.dangerSoft, fg: colors.danger },
    beige: { bg: colors.surfaceAlt, fg: colors.text },
    solidGreen: { bg: colors.success, fg: colors.white },
  };
  const c = map[tone];
  return (
    <View style={[styles.pill, { backgroundColor: c.bg }]}>
      {icon ? <Ionicons name={icon} size={14} color={c.fg} /> : null}
      <Text style={[styles.pillText, { color: c.fg }]}>{label}</Text>
    </View>
  );
}

const STAGE_TONE: Record<Stage, PillTone> = {
  shortlisted: 'grey',
  contacted: 'beige',
  confirmed: 'violet',
  draft_received: 'accent',
  changes_requested: 'red',
  approved: 'green',
  published: 'solidGreen',
};

export function StagePill({ stage }: { stage: Stage }) {
  return <Pill label={STAGE_LABEL[stage]} tone={STAGE_TONE[stage]} />;
}

export function Card({
  children,
  style,
  onPress,
  testID,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  onPress?: () => void;
  testID?: string;
}) {
  if (onPress) {
    return (
      <Pressable
        testID={testID}
        onPress={onPress}
        style={({ pressed }) => [
          styles.card,
          pressed && { backgroundColor: colors.surfaceAlt },
          style,
        ]}
      >
        {children}
      </Pressable>
    );
  }
  return (
    <View testID={testID} style={[styles.card, style]}>
      {children}
    </View>
  );
}

export function Avatar({
  name,
  avatar,
  size = 48,
}: {
  name: string;
  avatar?: AvatarKey;
  size?: number;
}) {
  if (avatar && avatars[avatar]) {
    return (
      <Image
        source={avatars[avatar]}
        style={{
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: colors.surfaceAlt,
        }}
        accessibilityLabel={name}
      />
    );
  }
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: colors.accentSoft,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Text style={{ color: colors.accentText, fontWeight: '800', fontSize: size * 0.36 }}>
        {initials(name)}
      </Text>
    </View>
  );
}

export function ChannelIcon({ channel, size = 18 }: { channel: Channel; size?: number }) {
  return channel === 'whatsapp' ? (
    <Ionicons name="logo-whatsapp" size={size} color={colors.whatsapp} />
  ) : (
    <Ionicons name="mail-outline" size={size} color={colors.text} />
  );
}

export function ChannelLabel({ channel, business }: { channel: Channel; business?: boolean }) {
  return (
    <View style={styles.row}>
      <ChannelIcon channel={channel} size={17} />
      <Text style={[type.small, { color: colors.text, marginLeft: 6 }]}>
        {channel === 'whatsapp' ? (business ? 'WhatsApp Business' : 'WhatsApp') : 'Email'}
      </Text>
    </View>
  );
}

export function CampaignLinkBar({
  name,
  onPress,
  muted,
  compact,
  testID,
}: {
  name: string;
  onPress?: () => void;
  muted?: boolean;
  compact?: boolean;
  testID?: string;
}) {
  const content = (
    <>
      <Ionicons
        name="link-outline"
        size={compact ? 15 : 18}
        color={colors.accent}
        style={{ transform: [{ rotate: '-45deg' }] }}
      />
      <Text
        style={[
          {
            marginLeft: 8,
            fontWeight: '700',
            color: muted ? colors.accentText : colors.text,
            fontSize: compact ? 14 : 16,
          },
          !compact && { flex: 1 },
        ]}
        numberOfLines={1}
      >
        {name}
      </Text>
      {onPress && !compact ? (
        <Ionicons name="chevron-forward" size={18} color={colors.text} />
      ) : null}
    </>
  );
  const style = [
    styles.campaignBar,
    compact && styles.campaignBarCompact,
    muted && { backgroundColor: colors.accentSoft },
  ];
  return onPress ? (
    <Pressable
      testID={testID}
      onPress={onPress}
      style={({ pressed }) => [style, pressed && { opacity: 0.8 }]}
    >
      {content}
    </Pressable>
  ) : (
    <View style={style}>{content}</View>
  );
}

export function ListRow({
  left,
  title,
  subtitle,
  right,
  onPress,
  chevron = true,
  testID,
  children,
}: {
  left?: React.ReactNode;
  title: string;
  subtitle?: string;
  right?: React.ReactNode;
  onPress?: () => void;
  chevron?: boolean;
  testID?: string;
  children?: React.ReactNode;
}) {
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed }) => [styles.listRow, pressed && { backgroundColor: colors.surfaceAlt }]}
    >
      {left ? <View style={{ marginRight: space.md }}>{left}</View> : null}
      <View style={{ flex: 1 }}>
        <Text style={type.h3} numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <Text style={[type.small, { marginTop: 2 }]} numberOfLines={2}>
            {subtitle}
          </Text>
        ) : null}
        {children}
      </View>
      {right}
      {onPress && chevron ? (
        <Ionicons name="chevron-forward" size={18} color={colors.text} style={{ marginLeft: 6 }} />
      ) : null}
    </Pressable>
  );
}

export function KeyValueRow({
  icon,
  label,
  value,
  onPress,
  customIcon,
}: {
  icon?: IconName;
  customIcon?: React.ReactNode;
  label: string;
  value: string;
  onPress?: () => void;
}) {
  return (
    <Pressable disabled={!onPress} onPress={onPress} style={styles.kvRow}>
      <View style={{ width: 30 }}>
        {customIcon ?? (icon ? <Ionicons name={icon} size={20} color={colors.text} /> : null)}
      </View>
      <Text style={[type.body, styles.kvLabel]}>{label}</Text>
      <Text style={[type.body, styles.kvValue]} numberOfLines={2}>
        {value}
      </Text>
      {onPress ? (
        <Ionicons name="chevron-forward" size={16} color={colors.text} style={{ marginLeft: 6 }} />
      ) : null}
    </Pressable>
  );
}

export function Divider({ style }: { style?: StyleProp<ViewStyle> }) {
  return (
    <View
      style={[{ height: StyleSheet.hairlineWidth, backgroundColor: colors.borderStrong }, style]}
    />
  );
}

export function Field({
  label,
  hint,
  style,
  prefix,
  right,
  error,
  ...input
}: TextInputProps & {
  label?: string;
  hint?: string;
  prefix?: string;
  right?: React.ReactNode;
  error?: string;
}) {
  return (
    <View style={{ marginBottom: space.md }}>
      {label ? <Text style={[type.label, { marginBottom: 6 }]}>{label}</Text> : null}
      <View
        style={[
          styles.inputWrap,
          input.multiline && { alignItems: 'flex-start' },
          error ? { borderColor: colors.danger } : null,
        ]}
      >
        {prefix ? <Text style={[type.body, { marginRight: 6 }]}>{prefix}</Text> : null}
        <TextInput
          placeholderTextColor={colors.textFaint}
          accessibilityLabel={label}
          {...input}
          style={[
            styles.input,
            input.multiline && { minHeight: 84, textAlignVertical: 'top' },
            style,
          ]}
        />
        {right}
      </View>
      {error ? (
        <Text
          style={[type.small, { color: colors.danger, marginTop: 4 }]}
          accessibilityRole="alert"
        >
          {error}
        </Text>
      ) : hint ? (
        <Text style={[type.tiny, { marginTop: 4 }]}>{hint}</Text>
      ) : null}
    </View>
  );
}

export interface Option<T extends string = string> {
  value: T;
  label: string;
  description?: string;
  left?: React.ReactNode;
}

export function OptionSheet<T extends string>(props: {
  visible: boolean;
  title: string;
  options: Option<T>[];
  selected?: T;
  onSelect: (v: T) => void;
  onClose: () => void;
}) {
  if (!props.visible) return null;
  return (
    <Portal>
      <Sheet {...props} />
    </Portal>
  );
}

/** Bottom sheet drawn inside the app (not a system modal), sliding up over a dimmed screen. */
function Sheet<T extends string>({
  title,
  options,
  selected,
  onSelect,
  onClose,
}: {
  title: string;
  options: Option<T>[];
  selected?: T;
  onSelect: (v: T) => void;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  const [progress] = React.useState(() => new Animated.Value(0));
  React.useEffect(() => {
    Animated.timing(progress, {
      toValue: 1,
      duration: 220,
      useNativeDriver: Platform.OS !== 'web',
    }).start();
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => sub.remove();
    // Runs once when the sheet opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <View style={StyleSheet.absoluteFill}>
      <Animated.View style={[StyleSheet.absoluteFill, styles.sheetBackdrop, { opacity: progress }]}>
        <Pressable style={{ flex: 1 }} onPress={onClose} accessibilityLabel="Close" />
      </Animated.View>
      <Animated.View
        style={[
          styles.sheetWrap,
          {
            transform: [
              { translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [420, 0] }) },
            ],
          },
        ]}
      >
        <View style={[styles.sheet, { paddingBottom: insets.bottom + space.lg }]}>
          <View style={styles.sheetHandle} />
          <Text style={[type.h2, { marginBottom: space.md }]}>{title}</Text>
          <ScrollView style={{ maxHeight: 420 }}>
            {options.map((o) => (
              <Pressable
                key={o.value}
                onPress={() => {
                  onSelect(o.value);
                  onClose();
                }}
                style={({ pressed }) => [
                  styles.sheetOption,
                  pressed && { backgroundColor: colors.surfaceAlt },
                ]}
              >
                {o.left ? <View style={{ marginRight: space.md }}>{o.left}</View> : null}
                <View style={{ flex: 1 }}>
                  <Text style={[type.body, { fontWeight: selected === o.value ? '800' : '500' }]}>
                    {o.label}
                  </Text>
                  {o.description ? <Text style={type.small}>{o.description}</Text> : null}
                </View>
                {selected === o.value ? (
                  <Ionicons name="checkmark" size={22} color={colors.primary} />
                ) : null}
              </Pressable>
            ))}
          </ScrollView>
        </View>
      </Animated.View>
    </View>
  );
}

export function SelectField<T extends string>({
  label,
  value,
  options,
  onChange,
  icon,
  placeholder = 'Choose',
  inline,
  testID,
}: {
  label?: string;
  value?: T;
  options: Option<T>[];
  onChange: (v: T) => void;
  icon?: React.ReactNode;
  placeholder?: string;
  inline?: boolean;
  testID?: string;
}) {
  const [open, setOpen] = React.useState(false);
  const current = options.find((o) => o.value === value);
  const control = (
    <Pressable
      testID={testID}
      onPress={() => setOpen(true)}
      style={[styles.inputWrap, styles.select, inline && { flex: 1 }]}
    >
      {icon ?? current?.left ?? null}
      <Text
        style={[
          type.body,
          { flex: 1, marginLeft: icon || current?.left ? 10 : 0 },
          !current && { color: colors.textFaint },
        ]}
        numberOfLines={1}
      >
        {current?.label ?? placeholder}
      </Text>
      <Ionicons name="chevron-down" size={18} color={colors.text} />
    </Pressable>
  );
  return (
    <View style={inline ? styles.inlineField : { marginBottom: space.md }}>
      {label ? (
        <Text style={[type.label, inline ? { width: 104 } : { marginBottom: 6 }]}>{label}</Text>
      ) : null}
      {control}
      <OptionSheet
        visible={open}
        title={label ?? placeholder}
        options={options}
        selected={value}
        onSelect={onChange}
        onClose={() => setOpen(false)}
      />
    </View>
  );
}

export function ToggleRow({
  label,
  value,
  onChange,
  icon,
  description,
  testID,
}: {
  label: string;
  value: boolean;
  onChange: (v: boolean) => void;
  icon?: IconName;
  description?: string;
  testID?: string;
}) {
  return (
    <View style={styles.toggleRow}>
      {icon ? (
        <Ionicons name={icon} size={20} color={colors.text} style={{ marginRight: 10 }} />
      ) : null}
      <View style={{ flex: 1 }}>
        <Text style={type.body}>{label}</Text>
        {description ? <Text style={type.tiny}>{description}</Text> : null}
      </View>
      <Switch
        testID={testID}
        value={value}
        onValueChange={onChange}
        trackColor={{ false: colors.borderStrong, true: colors.primary }}
        thumbColor={colors.white}
        {...onThumb(colors.white)}
        accessibilityLabel={label}
      />
    </View>
  );
}

export function ProgressBar({ value, max }: { value: number; max: number }) {
  const pct = max > 0 ? Math.min(1, Math.max(0, value / max)) : 0;
  return (
    <View style={styles.progressTrack}>
      <View style={[styles.progressFill, { width: `${pct * 100}%` }]} />
    </View>
  );
}

export interface TimelineItem {
  label: string;
  meta?: string;
  done: boolean;
}

export function Timeline({ items, large }: { items: TimelineItem[]; large?: boolean }) {
  return (
    <View>
      {items.map((item, i) => (
        <View key={`${item.label}-${i}`} style={{ flexDirection: 'row' }}>
          <View style={{ alignItems: 'center', width: 36 }}>
            <View
              style={[styles.tlDot, large && styles.tlDotLarge, !item.done && styles.tlDotTodo]}
            >
              {item.done ? (
                <Ionicons name="checkmark" size={large ? 20 : 15} color={colors.white} />
              ) : null}
            </View>
            {i < items.length - 1 ? (
              <View
                style={[styles.tlLine, !items[i + 1].done && { backgroundColor: colors.border }]}
              />
            ) : null}
          </View>
          <View
            style={{
              flex: 1,
              paddingLeft: 10,
              paddingBottom: large ? 26 : 18,
              paddingTop: large ? 4 : 1,
            }}
          >
            <Text
              style={[
                large ? type.h2 : type.body,
                { fontWeight: large ? '800' : '600' },
                !item.done && { color: colors.textMuted },
              ]}
            >
              {item.label}
              {item.meta ? (
                <Text
                  style={[
                    large ? type.h3 : type.small,
                    { fontWeight: '400', color: colors.textMuted },
                  ]}
                >{`  ·  ${item.meta}`}</Text>
              ) : null}
            </Text>
          </View>
        </View>
      ))}
    </View>
  );
}

export function StatTile({
  value,
  label,
  onPress,
}: {
  value: string;
  label: string;
  onPress?: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed }) => [styles.statTile, pressed && { backgroundColor: colors.surfaceAlt }]}
    >
      <Text style={styles.statValue}>{value}</Text>
      <Text style={[type.body, { marginTop: 2 }]}>{label}</Text>
    </Pressable>
  );
}

export function EmptyState({
  icon,
  title,
  body,
}: {
  icon: IconName;
  title: string;
  body?: string;
}) {
  return (
    <View style={{ alignItems: 'center', paddingVertical: space.xxl, paddingHorizontal: space.xl }}>
      <Ionicons name={icon} size={34} color={colors.textFaint} />
      <Text style={[type.h3, { marginTop: space.sm, textAlign: 'center' }]}>{title}</Text>
      {body ? (
        <Text style={[type.small, { textAlign: 'center', marginTop: 4 }]}>{body}</Text>
      ) : null}
    </View>
  );
}

export function Notice({
  icon = 'information-circle-outline',
  title,
  body,
  tone = 'accent',
  children,
}: {
  icon?: IconName;
  title: string;
  body?: string;
  tone?: 'accent' | 'green' | 'red';
  children?: React.ReactNode;
}) {
  const bg =
    tone === 'green' ? colors.successSoft : tone === 'red' ? colors.dangerSoft : colors.accentSoft;
  const fg = tone === 'green' ? colors.successText : tone === 'red' ? colors.danger : colors.accent;
  return (
    <View style={[styles.notice, { backgroundColor: bg }]}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
        <Ionicons name={icon} size={22} color={fg} style={{ marginRight: 10, marginTop: 1 }} />
        <View style={{ flex: 1 }}>
          <Text style={[type.body, { fontWeight: '700' }]}>{title}</Text>
          {body ? (
            <Text style={[type.small, { marginTop: 2, color: colors.text }]}>{body}</Text>
          ) : null}
        </View>
      </View>
      {children}
    </View>
  );
}

export const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: space.xl,
    marginBottom: space.sm,
  },
  button: {
    minHeight: 52,
    borderRadius: radius.md,
    borderWidth: 1.5,
    paddingHorizontal: space.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  buttonSmall: { minHeight: 38, paddingHorizontal: 12, borderRadius: radius.pill, borderWidth: 1 },
  buttonText: { fontSize: 18, fontWeight: '700' },
  buttonTextSmall: { fontSize: 14 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    height: 38,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surface,
    marginRight: 7,
  },
  chipText: { fontSize: 15, color: colors.text },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.pill,
  },
  pillText: { fontSize: 13, fontWeight: '700' },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: space.lg,
  },
  campaignBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surfaceAlt,
    borderRadius: radius.md,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  campaignBarCompact: {
    alignSelf: 'flex-start',
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: radius.sm,
  },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 4,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.borderStrong,
  },
  kvRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.borderStrong,
  },
  // The label keeps its width and a gap; the value takes the rest and wraps if it must.
  kvLabel: { color: colors.textMuted, width: 104, flexShrink: 0, marginRight: 12 },
  kvValue: {
    fontWeight: '700',
    flex: 1,
    flexShrink: 1,
    minWidth: 0,
    textAlign: 'right',
    // A long email is one unbroken word; let the browser break it instead of overflowing.
    ...(Platform.OS === 'web'
      ? ({ overflowWrap: 'anywhere', wordBreak: 'break-word' } as object)
      : null),
  },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    paddingHorizontal: 14,
    minHeight: 50,
  },
  input: {
    flex: 1,
    // On the web an <input> won't shrink below its default width without this, so a field
    // next to a label (the agreement's Quote) pushed the screen sideways.
    minWidth: 0,
    fontSize: 17,
    color: colors.text,
    paddingVertical: 12,
    // The field's own border shows focus; drop the browser's extra outline on web.
    ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null),
  },
  select: { paddingVertical: 12 },
  inlineField: { flexDirection: 'row', alignItems: 'center', marginBottom: space.md },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surfaceAlt,
    borderRadius: radius.md,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginBottom: space.md,
  },
  progressTrack: { height: 14, borderRadius: 7, backgroundColor: '#E1E4F0', overflow: 'hidden' },
  progressFill: { height: 14, borderRadius: 7, backgroundColor: colors.primary },
  tlDot: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: colors.successText,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tlDotLarge: { width: 34, height: 34, borderRadius: 17 },
  tlDotTodo: { backgroundColor: colors.surface, borderWidth: 2, borderColor: colors.borderStrong },
  tlLine: { width: 2, flex: 1, backgroundColor: colors.successText, minHeight: 14 },
  statTile: {
    flex: 1,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    padding: space.lg,
  },
  statValue: { fontSize: 40, fontWeight: '800', color: colors.primary, letterSpacing: -1 },
  notice: { borderRadius: radius.md, padding: 14, marginBottom: space.md },
  sheetBackdrop: { backgroundColor: colors.overlay },
  sheetWrap: { position: 'absolute', left: 0, right: 0, bottom: 0, alignItems: 'center' },
  sheet: {
    width: '100%',
    maxWidth: 520,
    alignSelf: 'center',
    backgroundColor: colors.bg,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingHorizontal: space.xl,
    paddingTop: space.md,
  },
  sheetHandle: {
    alignSelf: 'center',
    width: 44,
    height: 5,
    borderRadius: 3,
    backgroundColor: colors.borderStrong,
    marginBottom: space.lg,
  },
  sheetOption: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
});
