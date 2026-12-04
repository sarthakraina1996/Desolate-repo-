// Connected channels: one WhatsApp Business number and one PR mailbox per brand workspace.
import Ionicons from '@expo/vector-icons/Ionicons';
import { Text, View } from 'react-native';

import { BackRow, Screen, WorkspaceSwitcher } from '../../components/chrome';
import { showDialog } from '../../components/dialog';
import { Button, Card, Pill, Title } from '../../components/ui';
import { fmtDay, fmtTime } from '../../lib/format';
import { useStore } from '../../store/store';
import type { Channel, ChannelAccount } from '../../store/types';
import { colors, space, type } from '../../theme';

function ChannelCard({
  channel,
  account,
  title,
  subtitle,
  logo,
}: {
  channel: Channel;
  account: ChannelAccount;
  title: string;
  subtitle: string;
  logo: React.ReactNode;
}) {
  const { actions, showToast } = useStore();
  const connected = account.status === 'connected';
  return (
    <Card testID={`channel-${channel}`} style={{ marginBottom: space.lg }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 14 }}>
        <View style={{ width: 44, alignItems: 'center', paddingTop: 2 }}>{logo}</View>
        <View style={{ flex: 1 }}>
          <Text style={[type.h2, { fontSize: 22 }]}>{title}</Text>
          <Text style={[type.body, { color: colors.textMuted }]}>{subtitle}</Text>
          <Text style={[type.body, { fontWeight: '700', marginTop: 4 }]}>{account.address}</Text>
          <Text style={[type.tiny, { marginTop: 2 }]}>via {account.provider}</Text>
          <View style={{ marginTop: 10 }}>
            <Pill
              label={connected ? 'Connected' : 'Disconnected'}
              tone={connected ? 'green' : 'red'}
              icon={connected ? 'checkmark-circle-outline' : 'cloud-offline-outline'}
            />
          </View>
          {account.lastSyncAt ? (
            <Text style={[type.small, { marginTop: 8 }]}>
              Last sync {fmtDay(account.lastSyncAt)}, {fmtTime(account.lastSyncAt)}
            </Text>
          ) : null}
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
            {connected ? (
              <>
                <Button
                  small
                  label="Sync now"
                  icon="sync-outline"
                  variant="secondary"
                  onPress={() => {
                    actions.syncChannel(channel);
                    showToast({ icon: 'check', title: `${title} synced` });
                  }}
                />
                <Button
                  testID={`disconnect-${channel}`}
                  small
                  label="Disconnect"
                  variant="danger"
                  onPress={() =>
                    showDialog({
                      title: `Disconnect ${title}?`,
                      body: 'New messages stop arriving and replies on this channel fail until you reconnect. Conversation history stays in Collavue.',
                      actions: [
                        { label: 'Cancel', style: 'cancel' },
                        {
                          label: 'Disconnect',
                          style: 'destructive',
                          onPress: () => actions.setChannel(channel, 'disconnected'),
                        },
                      ],
                    })
                  }
                />
              </>
            ) : (
              <Button
                testID={`reconnect-${channel}`}
                label={channel === 'email' ? 'Connect email' : 'Reconnect WhatsApp'}
                onPress={() =>
                  showDialog({
                    title:
                      channel === 'email' ? 'Sign in with Google' : 'Reconnect WhatsApp Business',
                    body:
                      channel === 'email'
                        ? `Simulated: in production you sign in to ${account.address} with Google and approve mailbox access.`
                        : `Simulated: in production you confirm ${account.address} through Meta’s WhatsApp Business sign-up.`,
                    actions: [
                      { label: 'Cancel', style: 'cancel' },
                      {
                        label: 'Connect',
                        style: 'primary',
                        onPress: () => {
                          actions.setChannel(channel, 'connected');
                          showToast({ icon: 'check', title: `${title} connected` });
                        },
                      },
                    ],
                  })
                }
              />
            )}
          </View>
        </View>
      </View>
    </Card>
  );
}

export default function ChannelsScreen() {
  const { state } = useStore();
  return (
    <Screen tab="account">
      <BackRow
        label="Account"
        icon={<Ionicons name="person-outline" size={18} color={colors.text} />}
      />
      <WorkspaceSwitcher />
      <Title>Connected channels</Title>
      <ChannelCard
        channel="whatsapp"
        account={state.channels.whatsapp}
        title="WhatsApp Business"
        subtitle="Business number"
        logo={<Ionicons name="logo-whatsapp" size={40} color={colors.whatsapp} />}
      />
      <ChannelCard
        channel="email"
        account={state.channels.email}
        title="Google Workspace"
        subtitle="PR mailbox"
        logo={<Ionicons name="logo-google" size={36} color={colors.google} />}
      />
      <Text style={type.small}>
        Each brand workspace connects one WhatsApp Business number and one PR mailbox. Replies
        always go out on the channel the message came in on.
      </Text>
    </Screen>
  );
}
