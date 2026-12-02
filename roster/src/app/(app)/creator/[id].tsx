// Creator profile: contact details, private notes, campaign history and every linked conversation.
import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { Pressable, Text, View } from 'react-native';

import { BackRow, Screen } from '../../../components/chrome';
import { showDialog } from '../../../components/dialog';
import {
  Avatar,
  Card,
  ChannelIcon,
  EmptyState,
  KeyValueRow,
  SectionHeader,
  StagePill,
} from '../../../components/ui';
import { compactIndian, fmtListTime, inr } from '../../../lib/format';
import { campaignById, collabsForCreator, conversationsForCreator } from '../../../store/selectors';
import { useNow, useStore } from '../../../store/store';
import { DEAL_LABEL } from '../../../store/types';
import { colors, space, type } from '../../../theme';

export default function CreatorProfile() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { state, actions } = useStore();
  const now = useNow();
  const creator = state.creators.find((c) => c.id === id);

  if (!creator) {
    return (
      <Screen tab="creators">
        <BackRow />
        <EmptyState icon="person-outline" title="Creator not found" />
      </Screen>
    );
  }

  const collabs = collabsForCreator(state, creator.id).sort(
    (a, b) =>
      (campaignById(state, b.campaignId)?.startDate ?? 0) -
      (campaignById(state, a.campaignId)?.startDate ?? 0),
  );
  const convs = conversationsForCreator(state, creator.id);

  function edit(field: 'notes' | 'phone' | 'email', title: string) {
    if (!creator) return;
    showDialog({
      title,
      input: { initial: creator[field] ?? '', multiline: field === 'notes' },
      actions: [
        { label: 'Cancel', style: 'cancel' },
        {
          label: 'Save',
          style: 'primary',
          onPress: (v) => actions.updateCreator(creator.id, { [field]: v.trim() }),
        },
      ],
    });
  }

  return (
    <Screen tab="creators">
      <BackRow
        label="Creators"
        icon={<Ionicons name="people-outline" size={18} color={colors.text} />}
      />
      <View style={{ flexDirection: 'row', alignItems: 'center', marginVertical: space.md }}>
        <Avatar name={creator.name} avatar={creator.avatar} size={104} />
        <View style={{ marginLeft: space.lg, flex: 1 }}>
          <Text style={[type.title, { fontSize: 28, marginBottom: 2 }]}>{creator.name}</Text>
          <Text style={[type.body, { color: colors.textMuted }]}>{creator.handle}</Text>
          <Text style={[type.body, { color: colors.textMuted }]}>
            {creator.niche} creator · {creator.city}
          </Text>
        </View>
      </View>

      <KeyValueRow
        icon="logo-whatsapp"
        label="WhatsApp"
        value={creator.phone || 'Add number'}
        onPress={() => edit('phone', 'WhatsApp number')}
      />
      <KeyValueRow
        icon="mail-outline"
        label="Email"
        value={creator.email || 'Add email'}
        onPress={() => edit('email', 'Email address')}
      />
      <KeyValueRow icon="apps-outline" label="Platforms" value={creator.platforms.join(', ')} />
      {creator.followers ? (
        <KeyValueRow
          icon="people-outline"
          label="Followers"
          value={compactIndian(creator.followers)}
        />
      ) : null}

      <SectionHeader
        title="Private notes"
        action={
          <Pressable onPress={() => edit('notes', 'Private notes')} hitSlop={8} testID="edit-notes">
            <Text style={{ color: colors.green, fontWeight: '700', fontSize: 16 }}>Edit</Text>
          </Pressable>
        }
      />
      <Card style={{ backgroundColor: colors.saffronSoft, borderColor: colors.saffronSoft }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 6 }}>
          <Ionicons name="lock-closed" size={13} color={colors.saffronText} />
          <Text style={{ fontSize: 12, fontWeight: '800', color: colors.saffronText }}>
            ONLY YOUR TEAM SEES THIS
          </Text>
        </View>
        <Text style={type.body}>{creator.notes || 'No notes yet.'}</Text>
      </Card>

      <SectionHeader title="Campaign history" />
      {collabs.length === 0 ? (
        <Text style={type.small}>
          Not in any campaign yet. Add them from a campaign’s “Add creators”.
        </Text>
      ) : (
        collabs.map((col) => {
          const camp = campaignById(state, col.campaignId);
          return (
            <Card
              key={col.id}
              testID={`history-${col.id}`}
              onPress={() => router.push(`/collab/${col.id}` as Href)}
              style={{ marginBottom: 10 }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <View style={{ flex: 1 }}>
                  <Text style={type.h3}>{camp?.name}</Text>
                  <Text style={type.small}>
                    {col.deliverable} · {col.dealType === 'barter' ? 'Barter' : inr(col.fee)} ·{' '}
                    {DEAL_LABEL[col.dealType]}
                  </Text>
                </View>
                <StagePill stage={col.stage} />
              </View>
            </Card>
          );
        })
      )}

      <SectionHeader title="Messages" />
      {convs.length === 0 ? (
        <Text style={type.small}>No WhatsApp or email conversations linked yet.</Text>
      ) : (
        convs.map((c) => {
          const last = [...c.messages]
            .reverse()
            .find((m) => m.direction === 'in' || m.direction === 'out');
          return (
            <Card
              key={c.id}
              testID={`creator-conv-${c.id}`}
              onPress={() => router.push(`/conversation/${c.id}` as Href)}
              style={{ marginBottom: 10 }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <ChannelIcon channel={c.channel} size={22} />
                <View style={{ flex: 1 }}>
                  <Text style={type.h3} numberOfLines={1}>
                    {c.channel === 'email' ? c.subject : 'WhatsApp chat'}
                  </Text>
                  <Text style={type.small} numberOfLines={1}>
                    {last?.direction === 'out' ? 'You: ' : ''}
                    {last?.body}
                  </Text>
                </View>
                <Text style={type.tiny}>{fmtListTime(c.updatedAt, now)}</Text>
                {c.unread ? (
                  <View
                    style={{
                      width: 10,
                      height: 10,
                      borderRadius: 5,
                      backgroundColor: colors.saffron,
                    }}
                  />
                ) : null}
              </View>
            </Card>
          );
        })
      )}
    </Screen>
  );
}
