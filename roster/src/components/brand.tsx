// Brand pieces drawn with the social gradient: the logo mark, the wordmark and accent bars.
import Ionicons from '@expo/vector-icons/Ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { colors, GRADIENT, type } from '../theme';

/** Rounded-square app mark: the social gradient with a white R. */
export function LogoMark({ size = 30 }: { size?: number }) {
  return (
    <LinearGradient
      colors={GRADIENT}
      start={{ x: 0, y: 1 }}
      end={{ x: 1, y: 0 }}
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.3,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Text
        style={{ color: colors.white, fontWeight: '900', fontSize: size * 0.58, marginTop: -1 }}
        accessibilityElementsHidden
        importantForAccessibility="no"
      >
        R
      </Text>
    </LinearGradient>
  );
}

export function Wordmark({ size = 26 }: { size?: number }) {
  return (
    <View
      style={{ flexDirection: 'row', alignItems: 'center', gap: size * 0.32 }}
      accessibilityRole="header"
      accessibilityLabel="Roster"
    >
      <LogoMark size={size * 1.15} />
      <Text style={[type.wordmark, { fontSize: size }]}>Roster</Text>
    </View>
  );
}

/** A short gradient bar used under titles. */
export function GradientBar({
  width = 88,
  height = 5,
  style,
}: {
  width?: number;
  height?: number;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <LinearGradient
      colors={GRADIENT}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 0 }}
      style={[{ width, height, borderRadius: height / 2 }, style]}
    />
  );
}

/** The Guide's sparkle button: a gradient circle. */
export function GuideOrb({ size = 34 }: { size?: number }) {
  return (
    <LinearGradient
      colors={GRADIENT}
      start={{ x: 0, y: 1 }}
      end={{ x: 1, y: 0 }}
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Ionicons name="sparkles" size={size * 0.52} color={colors.white} />
    </LinearGradient>
  );
}
