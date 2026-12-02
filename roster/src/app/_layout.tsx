import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Text, View } from 'react-native';

import { ToastHost } from '../components/chrome';
import { DialogHost } from '../components/dialog';
import { PortalHost } from '../components/portal';
import { StoreProvider, useStore } from '../store/store';
import { colors, type } from '../theme';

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
      <Text style={[type.wordmark, { fontSize: 40 }]}>Roster</Text>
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
          <ToastHost />
          <DialogHost />
        </PortalHost>
      </StoreProvider>
      <StatusBar style="dark" />
    </View>
  );
}
