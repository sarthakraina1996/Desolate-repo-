import { Tabs } from 'expo-router/js-tabs';

import { TabBar, type TabName } from '../../../components/chrome';

/** Five tabs, always in this order: Today, Creators, Campaigns, Inbox, Account. */
export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{ headerShown: false }}
      tabBar={(props) => (
        <TabBar
          active={props.state.routes[props.state.index]?.name as TabName}
          onSelect={(name) => {
            const route = props.state.routes.find((r) => r.name === name);
            if (route) props.navigateToTab(route.key);
          }}
        />
      )}
    >
      <Tabs.Screen name="index" options={{ title: 'Today' }} />
      <Tabs.Screen name="creators" options={{ title: 'Creators' }} />
      <Tabs.Screen name="campaigns" options={{ title: 'Campaigns' }} />
      <Tabs.Screen name="inbox" options={{ title: 'Inbox' }} />
      <Tabs.Screen name="account" options={{ title: 'Account' }} />
    </Tabs>
  );
}
