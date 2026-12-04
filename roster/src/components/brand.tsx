// Brand pieces: the Collavue logo (mark, wordmark and the full stacked logo), the logo
// gradient accent bars and the Guide's button.
import Ionicons from '@expo/vector-icons/Ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { Image, View, type StyleProp, type ViewStyle } from 'react-native';

import { colors, GRADIENT, GRADIENT_BRIGHT } from '../theme';

/** The logo artwork, cut from the brand files on a transparent background (light screens). */
const LOGO = {
  mark: { src: require('../../assets/images/logo-mark.png'), ratio: 240 / 236 },
  word: { src: require('../../assets/images/logo-word.png'), ratio: 600 / 119 },
  full: { src: require('../../assets/images/logo.png'), ratio: 600 / 481 },
};

/** The C-and-V mark with the three people, without the name. */
export function LogoMark({ size = 30 }: { size?: number }) {
  return (
    <Image
      source={LOGO.mark.src}
      style={{ width: size * LOGO.mark.ratio, height: size }}
      resizeMode="contain"
      accessibilityElementsHidden
      importantForAccessibility="no"
    />
  );
}

/** Mark and name side by side, for headers. `size` is roughly the name's font size. */
export function Wordmark({ size = 26 }: { size?: number }) {
  const wordHeight = size * 0.74;
  return (
    <View
      style={{ flexDirection: 'row', alignItems: 'center', gap: size * 0.28 }}
      accessibilityRole="header"
      accessibilityLabel="Collavue"
    >
      <LogoMark size={size * 1.45} />
      <Image
        source={LOGO.word.src}
        style={{ width: wordHeight * LOGO.word.ratio, height: wordHeight }}
        resizeMode="contain"
        accessibilityElementsHidden
        importantForAccessibility="no"
      />
    </View>
  );
}

/** The full logo, mark above the name, for sign-in and loading screens. */
export function Logo({ width = 180, style }: { width?: number; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={style} accessibilityRole="header" accessibilityLabel="Collavue">
      <Image
        source={LOGO.full.src}
        style={{ width, height: width / LOGO.full.ratio }}
        resizeMode="contain"
        accessibilityElementsHidden
        importantForAccessibility="no"
      />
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
      colors={GRADIENT_BRIGHT}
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
