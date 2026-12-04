import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { View } from 'react-native';

import { Logo } from '../components/brand';
import { ToastHost } from '../components/chrome';
import { DialogHost } from '../components/dialog';
import { PortalHost } from '../components/portal';
import { ProTourBar } from '../components/tour';
import { StoreProvider, useStore } from '../store/store';
import { colors } from '../theme';

function Splash() {
  return (
    <View
      style={{
        flex: 1,
        backgroundColor: colors.bg,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Logo width={200} />
    </View>
  );
}

/** Signed out: only the sign-in screen. Signed in: the app, and sign-in is out of reach. */
function RootStack() {
  const { state } = useStore();
  const signedIn = !!state.session;
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }}>
      <Stack.Protected guard={signedIn}>
        <Stack.Screen name="(app)" />
      </Stack.Protected>
      <Stack.Protected guard={!signedIn}>
        <Stack.Screen name="login" options={{ animation: 'fade' }} />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <StoreProvider fallback={<Splash />}>
        <PortalHost>
          <RootStack />
          <ProTourBar />
          <ToastHost />
          <DialogHost />
        </PortalHost>
      </StoreProvider>
      <StatusBar style="dark" />
    </View>
  );
}
