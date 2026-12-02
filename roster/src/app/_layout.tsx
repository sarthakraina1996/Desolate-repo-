import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Text, View } from 'react-native';

import { ToastHost } from '../components/chrome';
import { DialogHost } from '../components/dialog';
import { StoreProvider } from '../store/store';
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

export default function RootLayout() {
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <StoreProvider fallback={<Splash />}>
        <Stack
          screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }}
        />
        <ToastHost />
        <DialogHost />
      </StoreProvider>
      <StatusBar style="dark" />
    </View>
  );
}
