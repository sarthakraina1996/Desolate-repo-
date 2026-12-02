import { Stack } from 'expo-router';

import { colors } from '../../theme';

/** Everything behind sign-in: the five tabs and every detail screen. */
export default function AppLayout() {
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }} />
  );
}
