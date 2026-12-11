import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';

import { AgencyMark } from '../../../components/agency';
import { Screen, WorkspaceSwitcher } from '../../../components/chrome';
import {
  Avatar,
  CampaignLinkBar,
  ChannelLabel,
  Chip,
  EmptyState,
  onThumb,
  Pill,
  Title,
} from '../../../components/ui';
import { firstName, fmtListTime } from '../../../lib/format';
import {
  agencyForConversation,
  campaignById,
  collabById,
  creatorById,
} from '../../../store/selectors';
import { useNow, useStore } from '../../../store/store';
import type { Channel, Conversation } from '../../../store/types';
import { colors, radius, space, type } from '../../../theme';

function preview(c: Conversation) {
  const last = [...c.messages].reverse().find((m) => m.direction === 'in' || m.direction === 'out');
  if (c.channel === 'email') return c.subject ?? last?.body ?? '';
  if (!last) return '';
  return last.direction === 'out' ? `You: ${last.body}` : last.body;
}

export default function InboxScreen() {
  const { state } = useStore();
  const now = useNow();
  const params = useLocalSearchParams<{ unread?: string }>();
  const [filter, setFilter] = useState<'all' | Channel>('all');
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [q, setQ] = useState('');

  useEffect(() => {
    if (params.unread === '1') setUnreadOnly(true);
  }, [params.unread]);

  const list = [...state.conversations]
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .filter((c) => {
      if (filter !== 'all' && c.channel !== filter) return false;
      if (unreadOnly && !c.unread) return false;
      if (q) {
        const creator = creatorById(state, c.creatorId);
        const text = [
          agencyForConversation(state, c)?.name,
          creator?.name,
          c.contact.name,
          c.contact.email,
          c.contact.phone,
          c.subject,
          creator?.handle,
          ...c.messages.map((m) => m.body),
        ]
          .join(' ')
          .toLowerCase();
        if (!text.includes(q.toLowerCase())) return false;
      }
      return true;
    });

  return (
    <Screen>
      <WorkspaceSwitcher />
      <Title>Inbox</Title>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ flexGrow: 0, marginBottom: space.md }}
        contentContainerStyle={s.filters}
      >
        <Chip label="All" active={filter === 'all'} onPress={() => setFilter('all')} />
        <Chip
          label="WhatsApp"
          active={filter === 'whatsapp'}
          onPress={() => setFilter('whatsapp')}
        />
        <Chip label="Email" active={filter === 'email'} onPress={() => setFilter('email')} />
        <View style={s.sep} />
        <Text style={[type.body, { marginRight: 6 }]}>Unread</Text>
        <Switch
          testID="unread-toggle"
          value={unreadOnly}
          onValueChange={setUnreadOnly}
          trackColor={{ false: colors.borderStrong, true: colors.accent }}
          thumbColor={colors.white}
          {...onThumb(colors.white)}
          accessibilityLabel="Unread only"
        />
      </ScrollView>
      <View style={s.search}>
        <Ionicons name="search-outline" size={20} color={colors.textMuted} />
        <TextInput
          testID="inbox-search"
          value={q}
          onChangeText={setQ}
          placeholder="Search agencies, creators, messages"
          placeholderTextColor={colors.textMuted}
          style={s.searchInput}
        />
      </View>

      {list.length === 0 ? (
        <EmptyState
          icon="chatbox-ellipses-outline"
          title={unreadOnly ? 'No unread messages' : 'No conversations'}
          body="Messages from your WhatsApp Business number and PR mailbox arrive here."
        />
      ) : (
        list.map((c) => {
          const creator = creatorById(state, c.creatorId);
          const agency = agencyForConversation(state, c);
          const collab = collabById(state, c.collabId);
          const campaign = campaignById(state, collab?.campaignId);
          return (
            <Pressable
              key={c.id}
              testID={`conv-${c.id}`}
              onPress={() => router.push(`/conversation/${c.id}` as Href)}
              style={({ pressed }) => [s.row, pressed && { backgroundColor: colors.surfaceAlt }]}
            >
              {agency ? (
                <AgencyMark agency={agency} size={64} />
              ) : (
                <Avatar name={c.contact.name} size={64} />
              )}
              <View style={{ flex: 1, marginLeft: space.md }}>
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <Text
                    style={[
                      type.h3,
                      { flex: 1, fontSize: 18, fontWeight: c.unread ? '800' : '700' },
                    ]}
                    numberOfLines={1}
                  >
                    {agency?.name ?? c.contact.name}
                  </Text>
                  <Text style={[type.small, { color: colors.text }]}>
                    {fmtListTime(c.updatedAt, now)}
                  </Text>
                </View>
                <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 3 }}>
                  <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <ChannelLabel channel={c.channel} />
                    {agency ? (
                      <Text style={type.small} numberOfLines={1}>
                        · {firstName(c.contact.name)}
                        {creator ? ` about ${firstName(creator.name)}` : ''}
                      </Text>
                    ) : null}
                  </View>
                  {c.unread ? <View style={s.dot} accessibilityLabel="Unread" /> : null}
                </View>
                <Text
                  style={[type.body, { marginTop: 3 }, c.unread && { fontWeight: '600' }]}
                  numberOfLines={1}
                >
                  {preview(c)}
                </Text>
                <View style={{ marginTop: 6, flexDirection: 'row' }}>
                  {campaign ? (
                    <CampaignLinkBar name={campaign.name} compact />
                  ) : creator ? (
                    <Pill label="Choose campaign" tone="accent" icon="link-outline" />
                  ) : agency ? (
                    <Pill label="Agency · no campaign" tone="accent" icon="business-outline" />
                  ) : (
                    <Pill label="New agency? Not linked" tone="accent" icon="add-circle-outline" />
                  )}
                </View>
              </View>
            </Pressable>
          );
        })
      )}
    </Screen>
  );
}

const s = StyleSheet.create({
  filters: { flexDirection: 'row', alignItems: 'center' },
  sep: {
    width: StyleSheet.hairlineWidth,
    height: 28,
    backgroundColor: colors.borderStrong,
    marginLeft: 2,
    marginRight: 10,
  },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    backgroundColor: colors.surface,
    gap: 8,
    marginBottom: space.sm,
  },
  searchInput: { flex: 1, fontSize: 16, paddingVertical: 10, color: colors.text },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingVertical: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.borderStrong,
  },
  dot: { width: 12, height: 12, borderRadius: 6, backgroundColor: colors.accent },
});
