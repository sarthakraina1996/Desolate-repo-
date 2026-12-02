// One conversation, kept on its original channel: WhatsApp opens as a chat, email as a thread.
import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useIsFocused, useLocalSearchParams, type Href } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type ScrollViewInstance,
} from 'react-native';

import { BackRow, Screen } from '../../../components/chrome';
import { showDialog } from '../../../components/dialog';
import {
  Avatar,
  Button,
  CampaignLinkBar,
  ChannelLabel,
  EmptyState,
  Notice,
  OptionSheet,
  type IconName,
} from '../../../components/ui';
import { domainOf, fmtDayLabel, fmtTime, sameDay } from '../../../lib/format';
import { photos } from '../../../lib/images';
import {
  activeCollabsForCreator,
  campaignById,
  collabById,
  conversationById,
  creatorById,
} from '../../../store/selectors';
import { useNow, useStore } from '../../../store/store';
import type { Conversation, Message } from '../../../store/types';
import { colors, radius, space, type } from '../../../theme';

const displayName = (addr?: string) => (addr ?? '').replace(/\s*<.*>$/, '') || addr || '';

export default function ConversationScreen() {
  const { id, prefill } = useLocalSearchParams<{ id: string; prefill?: string }>();
  const { state, actions, showToast } = useStore();
  const now = useNow();
  const focused = useIsFocused();
  const conv = conversationById(state, id);
  const creator = creatorById(state, conv?.creatorId);
  const collab = collabById(state, conv?.collabId);
  const campaign = campaignById(state, collab?.campaignId);
  const [mode, setMode] = useState<'reply' | 'note'>('reply');
  const [text, setText] = useState('');
  const [menu, setMenu] = useState(false);
  const scrollRef = useRef<ScrollViewInstance>(null);

  useEffect(() => {
    if (prefill) {
      setText(prefill);
      setMode('reply');
    }
  }, [prefill]);

  // Opening a conversation marks it read, including messages that arrive while it is open.
  useEffect(() => {
    if (conv?.unread && focused) actions.setUnread(conv.id, false);
  }, [conv?.unread, conv?.id, focused, actions]);

  if (!conv) {
    return (
      <Screen tab="inbox">
        <BackRow />
        <EmptyState icon="chatbox-ellipses-outline" title="Conversation not found" />
      </Screen>
    );
  }

  const isEmail = conv.channel === 'email';
  const channelAccount = state.channels[conv.channel];
  const activeCollabs = creator ? activeCollabsForCreator(state, creator.id, now) : [];
  const draftMessageIds = new Set(
    state.collabs.flatMap((c) => c.drafts.map((d) => d.messageId).filter(Boolean) as string[]),
  );
  const draftByMessage = (mid: string) =>
    state.collabs.flatMap((c) => c.drafts).find((d) => d.messageId === mid);

  function addToDraftReview(messageId?: string) {
    if (!conv) return;
    const r = actions.addToDraftReview(conv.id, { messageId });
    if (r.needsLink) {
      showDialog({
        title: 'Link this conversation first',
        body: 'Choose the creator and campaign this draft belongs to. The draft is then reviewed against that agreement.',
        actions: [
          { label: 'Not now', style: 'cancel' },
          {
            label: 'Link conversation',
            style: 'primary',
            onPress: () => router.push(`/link/${conv.id}` as Href),
          },
        ],
      });
      return;
    }
    if (r.needsUrl) {
      showDialog({
        title: 'Add a draft link',
        body: 'Paste the link to the draft. It is attached to the creator’s latest message in this conversation.',
        input: { placeholder: 'https://' },
        actions: [
          { label: 'Cancel', style: 'cancel' },
          {
            label: 'Add to review',
            style: 'primary',
            onPress: (url) => {
              const u = url.trim();
              if (!/^https?:\/\/\S+\.\S+/i.test(u)) {
                showDialog({
                  title: 'That is not a link',
                  body: 'Paste a full link starting with https://',
                });
                return;
              }
              const r2 = actions.addToDraftReview(conv.id, { url: u });
              if (r2.draftId) {
                showToast({
                  icon: 'check',
                  title: 'Added to draft review',
                  body: 'It is now in Today.',
                });
                router.push(`/review/${r2.draftId}` as Href);
              }
            },
          },
        ],
      });
      return;
    }
    if (r.draftId) {
      const already = messageId ? draftMessageIds.has(messageId) : false;
      if (!already)
        showToast({
          icon: 'check',
          title: 'Added to draft review',
          body: 'A review task is now in Today.',
        });
      router.push(`/review/${r.draftId}` as Href);
    }
  }

  function send() {
    if (!conv || !text.trim()) return;
    if (mode === 'note') actions.addNote(conv.id, text);
    else actions.sendReply(conv.id, text);
    setText('');
  }

  const openProfile = () =>
    creator
      ? router.push(`/creator/${creator.id}` as Href)
      : showDialog({
          title: 'No creator profile yet',
          body: 'Link this conversation to an existing creator or create a new one.',
          actions: [
            { label: 'Not now', style: 'cancel' },
            {
              label: 'Link to creator',
              style: 'primary',
              onPress: () => router.push(`/link/${conv.id}` as Href),
            },
          ],
        });

  const prActions: { label: string; icon: IconName; onPress: () => void; testID: string }[] = [
    {
      label: 'Add to draft review',
      icon: 'film-outline',
      onPress: () => addToDraftReview(),
      testID: 'pr-draft',
    },
    {
      label: 'Set follow-up',
      icon: 'calendar-outline',
      onPress: () => router.push(`/followup/${conv.id}` as Href),
      testID: 'pr-followup',
    },
    {
      label: 'Open creator profile',
      icon: 'person-outline',
      onPress: openProfile,
      testID: 'pr-profile',
    },
  ];

  const header = (
    <View>
      {isEmail ? (
        <>
          <BackRow
            label="Email"
            icon={<Ionicons name="mail-outline" size={20} color={colors.text} />}
            right={<MenuButton onPress={() => setMenu(true)} />}
          />
          <Text style={s.subject} numberOfLines={2}>
            {conv.subject ?? '(no subject)'}
          </Text>
        </>
      ) : (
        <View style={s.chatHead}>
          <BackRow />
          <Pressable
            onPress={openProfile}
            style={{ flexDirection: 'row', alignItems: 'center', flex: 1, marginLeft: 6 }}
          >
            <Avatar name={creator?.name ?? conv.contact.name} avatar={creator?.avatar} size={60} />
            <View style={{ marginLeft: 12, flex: 1 }}>
              <Text style={[type.h2, { fontSize: 20 }]} numberOfLines={1}>
                {creator?.name ?? conv.contact.name}
              </Text>
              <Text style={type.small} numberOfLines={1}>
                {creator?.handle ?? conv.contact.phone}
              </Text>
              <ChannelLabel channel="whatsapp" business />
            </View>
          </Pressable>
          <MenuButton onPress={() => setMenu(true)} />
        </View>
      )}

      {channelAccount.status !== 'connected' ? (
        <Notice
          tone="red"
          icon="cloud-offline-outline"
          title={isEmail ? 'PR mailbox disconnected' : 'WhatsApp number disconnected'}
          body="Replies will fail until it is reconnected."
        >
          <Button
            label="Reconnect"
            small
            variant="secondary"
            style={{ alignSelf: 'flex-start', marginTop: 8 }}
            onPress={() => router.push('/channels' as Href)}
          />
        </Notice>
      ) : null}

      {!creator ? (
        <Notice
          icon="person-add-outline"
          title={`No creator matches ${conv.contact.phone ?? conv.contact.email}`}
          body={`Saved as “${conv.contact.name}”. Link it to an existing creator or create a new profile.`}
        >
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
            <Button
              testID="link-creator"
              label="Link to creator"
              small
              variant="secondary"
              onPress={() => router.push(`/link/${conv.id}` as Href)}
            />
            <Button
              testID="create-creator"
              label="Create creator"
              small
              onPress={() =>
                router.push({
                  pathname: '/creator/new',
                  params: {
                    fromConversation: conv.id,
                    name: conv.contact.name,
                    phone: conv.contact.phone ?? '',
                    email: conv.contact.email ?? '',
                  },
                })
              }
            />
          </View>
        </Notice>
      ) : campaign && collab ? (
        <CampaignLinkBar
          testID="campaign-bar"
          name={campaign.name}
          onPress={() => router.push(`/collab/${collab.id}` as Href)}
        />
      ) : (
        <CampaignLinkBar
          testID="campaign-bar"
          muted
          name={
            activeCollabs.length > 1
              ? `Choose campaign · ${activeCollabs.length} active collaborations`
              : 'Not linked to a campaign · Link'
          }
          onPress={() => router.push(`/link/${conv.id}` as Href)}
        />
      )}

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ marginTop: 10, flexGrow: 0 }}
      >
        {prActions.map((a) => (
          <Pressable
            key={a.label}
            testID={a.testID}
            onPress={a.onPress}
            style={({ pressed }) => [s.prAction, pressed && { backgroundColor: colors.surfaceAlt }]}
          >
            <Ionicons name={a.icon} size={16} color={colors.green} />
            <Text style={s.prActionText}>{a.label}</Text>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );

  const lastIncomingId = [...conv.messages].reverse().find((m) => m.direction === 'in')?.id;

  const composer = (
    <View>
      <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 6, gap: 6 }}>
        <ModeTab
          label={isEmail ? 'Reply by email' : 'Reply on WhatsApp'}
          active={mode === 'reply'}
          onPress={() => setMode('reply')}
          testID="mode-reply"
        />
        <ModeTab
          label="Private note"
          icon="lock-closed-outline"
          active={mode === 'note'}
          onPress={() => setMode('note')}
          testID="mode-note"
        />
      </View>
      <Text style={[type.tiny, { marginBottom: 6 }]} numberOfLines={1}>
        {mode === 'note'
          ? 'Only your team sees notes. Nothing is sent to the creator.'
          : isEmail
            ? `Sends from ${channelAccount.address} to ${conv.contact.email}`
            : `Sends from ${channelAccount.address} to ${conv.contact.phone}`}
      </Text>
      <View style={s.composer}>
        <Pressable
          hitSlop={8}
          onPress={() =>
            showDialog({
              title: isEmail ? 'Reply' : 'Attachments',
              body: isEmail
                ? 'Replies stay in this email thread, with the same subject.'
                : 'Attachments are switched off in the demo.',
            })
          }
        >
          <Ionicons name={isEmail ? 'return-up-back' : 'attach'} size={26} color={colors.text} />
        </Pressable>
        <TextInput
          testID="composer-input"
          value={text}
          onChangeText={setText}
          placeholder={
            mode === 'note'
              ? 'Private note for your team'
              : isEmail
                ? 'Reply by email'
                : 'Reply on WhatsApp'
          }
          placeholderTextColor={colors.textMuted}
          multiline
          style={[
            s.input,
            mode === 'note' && {
              backgroundColor: colors.saffronSoft,
              borderColor: colors.saffronSoft,
            },
          ]}
        />
        <Pressable
          testID="send"
          accessibilityLabel={
            mode === 'note' ? 'Save note' : isEmail ? 'Send email' : 'Send WhatsApp'
          }
          onPress={send}
          disabled={!text.trim()}
          style={[
            s.send,
            {
              backgroundColor: mode === 'note' ? colors.saffron : colors.green,
              opacity: text.trim() ? 1 : 0.5,
            },
          ]}
        >
          <Ionicons name={mode === 'note' ? 'checkmark' : 'send'} size={20} color={colors.white} />
        </Pressable>
      </View>
    </View>
  );

  return (
    <Screen tab="inbox" scroll={false} footer={composer}>
      <View style={s.headerWrap}>{header}</View>
      <ScrollView
        ref={scrollRef}
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingHorizontal: space.xl, paddingVertical: space.md }}
        onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: false })}
        keyboardShouldPersistTaps="handled"
      >
        {conv.messages.map((m, i) => {
          const prev = conv.messages[i - 1];
          const showDay = !prev || !sameDay(prev.at, m.at);
          return (
            <View key={m.id}>
              {showDay ? <DayDivider label={fmtDayLabel(m.at, now)} /> : null}
              {m.direction === 'event' ? (
                <EventLine message={m} />
              ) : m.direction === 'note' ? (
                <NoteCard message={m} />
              ) : isEmail ? (
                <EmailCard
                  conv={conv}
                  message={m}
                  creatorAvatar={creator?.avatar}
                  creatorName={creator?.name}
                  onRetry={() => actions.retry(conv.id, m.id)}
                  onFollowUp={
                    m.id === lastIncomingId
                      ? () => router.push(`/followup/${conv.id}` as Href)
                      : undefined
                  }
                />
              ) : (
                <Bubble
                  message={m}
                  onRetry={() => actions.retry(conv.id, m.id)}
                  inReview={!!draftByMessage(m.id)}
                  onDraft={() => addToDraftReview(m.id)}
                />
              )}
            </View>
          );
        })}
      </ScrollView>

      <OptionSheet
        visible={menu}
        title="Conversation"
        onClose={() => setMenu(false)}
        options={[
          {
            value: 'unread',
            label: 'Mark as unread',
            left: <Ionicons name="mail-unread-outline" size={20} color={colors.text} />,
          },
          {
            value: 'link',
            label: creator ? 'Change creator or campaign' : 'Link to creator',
            left: <Ionicons name="link-outline" size={20} color={colors.text} />,
          },
          ...(collab
            ? [
                {
                  value: 'collab',
                  label: 'Open campaign deliverable',
                  left: <Ionicons name="megaphone-outline" size={20} color={colors.text} />,
                },
              ]
            : []),
          {
            value: 'profile',
            label: 'Open creator profile',
            left: <Ionicons name="person-outline" size={20} color={colors.text} />,
          },
        ]}
        onSelect={(v) => {
          if (v === 'unread') {
            actions.setUnread(conv.id, true);
            router.back();
          }
          if (v === 'link') router.push(`/link/${conv.id}` as Href);
          if (v === 'collab' && collab) router.push(`/collab/${collab.id}` as Href);
          if (v === 'profile') openProfile();
        }}
      />
    </Screen>
  );
}

function MenuButton({ onPress }: { onPress: () => void }) {
  return (
    <Pressable onPress={onPress} hitSlop={12} accessibilityLabel="More options" testID="conv-menu">
      <Ionicons name="ellipsis-horizontal" size={26} color={colors.text} />
    </Pressable>
  );
}

function ModeTab({
  label,
  active,
  onPress,
  icon,
  testID,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
  icon?: IconName;
  testID?: string;
}) {
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      style={[s.modeTab, active && { backgroundColor: colors.text }]}
    >
      {icon ? <Ionicons name={icon} size={13} color={active ? colors.white : colors.text} /> : null}
      <Text style={{ fontSize: 13, fontWeight: '700', color: active ? colors.white : colors.text }}>
        {label}
      </Text>
    </Pressable>
  );
}

function DayDivider({ label }: { label: string }) {
  return (
    <View style={s.dayDivider}>
      <View style={s.dayLine} />
      <Text style={s.dayLabel}>{label}</Text>
      <View style={s.dayLine} />
    </View>
  );
}

function EventLine({ message }: { message: Message }) {
  return (
    <View style={s.event}>
      <Ionicons name="sparkles-outline" size={13} color={colors.textMuted} />
      <Text style={[type.tiny, { flexShrink: 1 }]}>
        {message.body} · {fmtTime(message.at)}
      </Text>
    </View>
  );
}

function NoteCard({ message }: { message: Message }) {
  return (
    <View style={s.note}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 }}>
        <Ionicons name="lock-closed" size={13} color={colors.saffronText} />
        <Text style={{ fontSize: 12, fontWeight: '800', color: colors.saffronText }}>
          PRIVATE NOTE · TEAM ONLY
        </Text>
        <Text style={[type.tiny, { marginLeft: 'auto' }]}>{fmtTime(message.at)}</Text>
      </View>
      <Text style={type.body}>{message.body}</Text>
    </View>
  );
}

function StatusIcon({ message }: { message: Message }) {
  switch (message.status) {
    case 'sending':
      return <Ionicons name="time-outline" size={15} color={colors.textMuted} />;
    case 'sent':
      return <Ionicons name="checkmark" size={16} color={colors.textMuted} />;
    case 'delivered':
      return <Ionicons name="checkmark-done" size={16} color={colors.textMuted} />;
    case 'read':
      return <Ionicons name="checkmark-done" size={16} color={colors.greenText} />;
    case 'failed':
      return <Ionicons name="alert-circle" size={16} color={colors.danger} />;
    default:
      return null;
  }
}

const STATUS_TEXT: Record<string, string> = {
  sending: 'Sending…',
  sent: 'Sent',
  delivered: 'Delivered',
  read: 'Read',
  failed: 'Not sent',
};

function FailedRow({ message, onRetry }: { message: Message; onRetry: () => void }) {
  return (
    <Pressable
      testID="retry"
      onPress={onRetry}
      style={s.failed}
      accessibilityRole="button"
      accessibilityLabel="Retry sending"
    >
      <Ionicons name="alert-circle" size={16} color={colors.danger} />
      <Text style={{ color: colors.danger, fontSize: 13, flexShrink: 1 }}>
        {message.error ?? 'Not sent.'}
      </Text>
      <Text style={{ color: colors.danger, fontWeight: '800', fontSize: 13 }}>Retry</Text>
    </Pressable>
  );
}

function Bubble({
  message,
  onRetry,
  onDraft,
  inReview,
}: {
  message: Message;
  onRetry: () => void;
  onDraft: () => void;
  inReview: boolean;
}) {
  const out = message.direction === 'out';
  return (
    <View style={{ alignItems: out ? 'flex-end' : 'flex-start', marginBottom: 10 }}>
      <View style={[s.bubble, out ? s.bubbleOut : s.bubbleIn, message.link && { width: '86%' }]}>
        <Text style={[type.body, { fontSize: 17 }]}>{message.body}</Text>
        <View style={s.meta}>
          <Text style={type.tiny}>{fmtTime(message.at)}</Text>
          {out ? <StatusIcon message={message} /> : null}
        </View>
        {message.link ? (
          <View style={s.linkCard}>
            {message.link.thumb ? (
              <View>
                <Image source={photos[message.link.thumb]} style={s.thumb} resizeMode="cover" />
                <View style={s.play}>
                  <Ionicons name="play" size={22} color={colors.white} style={{ marginLeft: 3 }} />
                </View>
              </View>
            ) : null}
            <Pressable
              style={s.linkTitleRow}
              onPress={() =>
                showDialog({
                  title: message.link?.title ?? 'Draft link',
                  body: `${message.link?.url}\n\nIn production this opens the creator’s draft. Demo links are fictional.`,
                })
              }
            >
              <View style={{ flex: 1 }}>
                <Text style={[type.h3]} numberOfLines={1}>
                  {message.link.title}
                </Text>
                <Text style={type.tiny}>{domainOf(message.link.url)}</Text>
              </View>
              <Ionicons name="open-outline" size={20} color={colors.text} />
            </Pressable>
            {!out ? (
              <Button
                testID="add-draft-review"
                label={inReview ? 'In draft review · Open' : 'Add to draft review'}
                variant={inReview ? 'secondary' : 'primary'}
                icon={inReview ? 'checkmark-circle-outline' : undefined}
                onPress={onDraft}
                style={{ minHeight: 44, marginTop: 8 }}
              />
            ) : null}
          </View>
        ) : null}
      </View>
      {message.status === 'failed' ? <FailedRow message={message} onRetry={onRetry} /> : null}
    </View>
  );
}

function EmailCard({
  conv,
  message,
  creatorAvatar,
  creatorName,
  onRetry,
  onFollowUp,
}: {
  conv: Conversation;
  message: Message;
  creatorAvatar?: Parameters<typeof Avatar>[0]['avatar'];
  creatorName?: string;
  onRetry: () => void;
  onFollowUp?: () => void;
}) {
  const out = message.direction === 'out';
  const fromName = out
    ? 'June Street Café PR'
    : (creatorName ?? displayName(message.from) ?? conv.contact.name);
  const toLabel = out ? displayName(message.to?.[0]) || conv.contact.name : 'PR team';
  return (
    <View style={{ marginBottom: 14 }}>
      <View style={s.emailHead}>
        {out ? (
          <View style={s.brandAvatar}>
            <Text style={{ color: colors.white, fontWeight: '800' }}>JS</Text>
          </View>
        ) : (
          <Avatar name={fromName} avatar={creatorAvatar} size={52} />
        )}
        <View style={{ flex: 1, marginLeft: 12 }}>
          <Text style={[type.h3, { fontSize: 18, fontWeight: '800' }]} numberOfLines={1}>
            {fromName}
          </Text>
          <Text style={type.small} numberOfLines={1}>
            To: {toLabel}
          </Text>
        </View>
        <Text style={type.small}>{fmtTime(message.at)}</Text>
      </View>
      <View style={[s.emailBody, out && { backgroundColor: '#F4F8F1' }]}>
        {message.subject ? (
          <Text style={[type.tiny, { marginBottom: 8 }]}>Subject: {message.subject}</Text>
        ) : null}
        <Text style={[type.body, { fontSize: 17, lineHeight: 25 }]}>{message.body}</Text>
        {out ? (
          <View style={[s.meta, { justifyContent: 'flex-start', marginTop: 10 }]}>
            <StatusIcon message={message} />
            <Text style={type.tiny}>{STATUS_TEXT[message.status ?? 'sent']}</Text>
          </View>
        ) : null}
      </View>
      {message.status === 'failed' ? <FailedRow message={message} onRetry={onRetry} /> : null}
      {onFollowUp ? (
        <Button
          testID="email-followup"
          label="Set follow-up"
          icon="calendar-outline"
          variant="secondary"
          onPress={onFollowUp}
          style={{ marginTop: 12, borderRadius: 26 }}
        />
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  headerWrap: {
    paddingHorizontal: space.xl,
    paddingBottom: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  chatHead: { flexDirection: 'row', alignItems: 'center', paddingTop: 4, paddingBottom: 10 },
  subject: {
    fontSize: 26,
    fontWeight: '800',
    color: colors.text,
    letterSpacing: -0.4,
    marginTop: 6,
    marginBottom: 12,
  },
  prAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: colors.green,
    borderRadius: radius.pill,
    paddingHorizontal: 12,
    height: 34,
    marginRight: 8,
  },
  prActionText: { fontSize: 14, fontWeight: '700', color: colors.green },
  dayDivider: { flexDirection: 'row', alignItems: 'center', marginVertical: 10 },
  dayLine: { flex: 1, height: StyleSheet.hairlineWidth, backgroundColor: colors.borderStrong },
  dayLabel: {
    marginHorizontal: 10,
    fontSize: 13,
    color: colors.textMuted,
    backgroundColor: colors.surfaceAlt,
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 8,
    overflow: 'hidden',
  },
  event: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'center',
    gap: 6,
    backgroundColor: '#EFE9DD',
    borderRadius: radius.pill,
    paddingHorizontal: 12,
    paddingVertical: 5,
    marginBottom: 10,
    maxWidth: '92%',
  },
  note: {
    backgroundColor: colors.saffronSoft,
    borderRadius: radius.md,
    borderLeftWidth: 4,
    borderLeftColor: colors.saffron,
    padding: 12,
    marginBottom: 10,
  },
  bubble: {
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 6,
    maxWidth: '86%',
  },
  bubbleIn: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderTopLeftRadius: 4,
  },
  bubbleOut: { backgroundColor: colors.bubbleOut, borderTopRightRadius: 4 },
  meta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 4,
    marginTop: 2,
  },
  linkCard: { marginTop: 8, marginBottom: 6 },
  thumb: { width: '100%', height: 150, borderRadius: 10 },
  play: {
    position: 'absolute',
    top: 51,
    left: '50%',
    marginLeft: -24,
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  linkTitleRow: { flexDirection: 'row', alignItems: 'center', marginTop: 8 },
  failed: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 4,
    paddingVertical: 4,
    maxWidth: '90%',
  },
  emailHead: { flexDirection: 'row', alignItems: 'center', marginBottom: 10 },
  brandAvatar: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: colors.green,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emailBody: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 16,
  },
  composer: { flexDirection: 'row', alignItems: 'flex-end', gap: 10 },
  input: {
    flex: 1,
    minHeight: 48,
    maxHeight: 120,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: 24,
    paddingHorizontal: 18,
    paddingTop: 13,
    paddingBottom: 12,
    fontSize: 17,
    color: colors.text,
    backgroundColor: colors.surface,
  },
  send: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  modeTab: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceAlt,
  },
});
