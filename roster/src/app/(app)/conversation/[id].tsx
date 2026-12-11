// One conversation, kept on its original channel: WhatsApp opens as a chat, email as a thread.
import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useIsFocused, useLocalSearchParams, type Href } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
  Image,
  Platform,
  Pressable,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { AgencyMark } from '../../../components/agency';
import { BackRow, Screen } from '../../../components/chrome';
import { showDialog } from '../../../components/dialog';
import { askForPro, useIsPro } from '../../../components/pro';
import { TourSpot } from '../../../components/tour';
import { Avatar, Button, EmptyState, OptionSheet, type IconName } from '../../../components/ui';
import { domainOf, firstName, fmtDayLabel, fmtTime, sameDay } from '../../../lib/format';
import { photos } from '../../../lib/images';
import { autoRepliesOf, AUTO_RULES, suggestReplies, summarise } from '../../../store/assistant';
import {
  activeCollabsForCreator,
  agencyForConversation,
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
  const agency = agencyForConversation(state, conv);
  const collab = collabById(state, conv?.collabId);
  const campaign = campaignById(state, collab?.campaignId);
  const [mode, setMode] = useState<'reply' | 'note'>('reply');
  const [text, setText] = useState('');
  const [menu, setMenu] = useState(false);
  const pro = useIsPro();
  const scrollRef = useRef<ScrollViewInstance>(null);

  useEffect(() => {
    if (prefill) {
      setText(prefill);
      setMode('reply');
    }
  }, [prefill]);

  // A reply Collavue Guide drafted (auto-replies in draft mode) waits in the message box.
  // Adjusted while rendering, once per new draft, so it shows on the first paint.
  const drafted = conv?.draftReply;
  const [seenDraft, setSeenDraft] = useState<number | undefined>(undefined);
  if (drafted && drafted.at !== seenDraft && !prefill) {
    setSeenDraft(drafted.at);
    if (!text.trim()) setText(drafted.text);
    setMode('reply');
  }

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
        body: 'Choose the agency, the creator and the campaign this draft belongs to. The draft is then reviewed against that booking.',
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
        body: 'Paste the link to the draft. It is attached to the agency’s latest message in this conversation.',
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

  function showSummary() {
    if (!conv) return;
    if (!pro) {
      askForPro('thread summaries');
      return;
    }
    showDialog({
      title: 'Conversation summary',
      body: summarise(state, conv)
        .map((l) => `•  ${l}`)
        .join('\n\n'),
      actions: [{ label: 'Done', style: 'primary' }],
    });
  }

  function send() {
    if (!conv || !text.trim()) return;
    if (mode === 'note') actions.addNote(conv.id, text);
    else actions.sendReply(conv.id, text);
    setText('');
  }

  const openProfile = () =>
    agency
      ? router.push(`/agency/${agency.id}` as Href)
      : showDialog({
          title: 'No agency linked yet',
          body: 'Link this conversation to an agency you work with, or add the agency.',
          actions: [
            { label: 'Not now', style: 'cancel' },
            {
              label: 'Link to agency',
              style: 'primary',
              onPress: () => router.push(`/link/${conv.id}` as Href),
            },
          ],
        });

  const prActions: {
    label: string;
    icon: IconName;
    onPress: () => void;
    testID: string;
  }[] = [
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
      label: 'Open agency',
      icon: 'business-outline',
      onPress: openProfile,
      testID: 'pr-profile',
    },
    ...(pro
      ? [
          {
            label: 'Summarise',
            icon: 'sparkles-outline' as IconName,
            onPress: showSummary,
            testID: 'pr-summary',
          },
        ]
      : []),
  ];

  const name = agency?.name ?? conv.contact.name;
  // Who wrote, and which creator on the roster the thread is about.
  const who = creator
    ? `${firstName(conv.contact.name)} · about ${firstName(creator.name)}`
    : conv.contact.name;
  // The actions row is hidden until opened; the choice is remembered on this device.
  const toolsOpen = !!state.prefs?.conversationActions;
  // Shown under the name, so the campaign stays visible while the actions row is hidden.
  const campaignLabel = campaign
    ? campaign.name
    : creator
      ? activeCollabs.length > 1
        ? `Choose campaign (${activeCollabs.length})`
        : 'Not linked to a campaign'
      : '';
  const subtitle = [who, campaignLabel].filter(Boolean).join(' · ');
  const header = (
    <View>
      <View style={s.topRow}>
        <Pressable
          testID="back"
          accessibilityRole="button"
          accessibilityLabel="Back"
          hitSlop={12}
          onPress={() => (router.canGoBack() ? router.back() : router.navigate('/inbox' as Href))}
        >
          <Ionicons name="arrow-back" size={24} color={colors.text} />
        </Pressable>
        {isEmail ? (
          <View style={s.mailIcon}>
            <Ionicons name="mail-outline" size={19} color={colors.text} />
          </View>
        ) : agency ? (
          <AgencyMark agency={agency} size={38} />
        ) : (
          <Avatar name={name} size={38} />
        )}
        <Pressable onPress={openProfile} style={{ flex: 1 }} accessibilityRole="button">
          <Text style={s.topTitle} numberOfLines={1}>
            {isEmail ? (conv.subject ?? '(no subject)') : name}
          </Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            {isEmail ? (
              <Ionicons name="mail-outline" size={13} color={colors.textMuted} />
            ) : (
              <Ionicons name="logo-whatsapp" size={13} color={colors.whatsapp} />
            )}
            <Text style={type.tiny} numberOfLines={1}>
              {isEmail ? `${agency ? `${agency.name} · ` : ''}${subtitle}` : subtitle}
            </Text>
          </View>
        </Pressable>
        <Pressable
          testID="toggle-actions"
          accessibilityRole="button"
          accessibilityLabel={toolsOpen ? 'Hide actions' : 'Show actions'}
          accessibilityState={{ expanded: toolsOpen }}
          hitSlop={6}
          onPress={() => actions.setPrefs({ conversationActions: !toolsOpen })}
          style={[s.toggle, toolsOpen && s.toggleOn]}
        >
          <Ionicons
            name="flash-outline"
            size={14}
            color={toolsOpen ? colors.white : colors.primary}
          />
          <Text style={[s.toggleText, toolsOpen && { color: colors.white }]}>Actions</Text>
          <Ionicons
            name={toolsOpen ? 'chevron-up' : 'chevron-down'}
            size={13}
            color={toolsOpen ? colors.white : colors.primary}
          />
        </Pressable>
        <MenuButton onPress={() => setMenu(true)} />
      </View>

      {channelAccount.status !== 'connected' ? (
        <Pressable onPress={() => router.push('/channels' as Href)} style={s.alert}>
          <Ionicons name="cloud-offline-outline" size={16} color={colors.danger} />
          <Text style={[type.small, { color: colors.danger, flex: 1 }]} numberOfLines={1}>
            {isEmail ? 'PR mailbox disconnected' : 'WhatsApp number disconnected'}. Replies will
            fail.
          </Text>
          <Text style={{ color: colors.danger, fontWeight: '800', fontSize: 13 }}>Reconnect</Text>
        </Pressable>
      ) : null}

      {!agency ? (
        <View style={s.unmatched}>
          <Text style={[type.small, { color: colors.text }]} numberOfLines={2}>
            <Text style={{ fontWeight: '800' }}>
              No agency matches {conv.contact.phone ?? conv.contact.email}.
            </Text>{' '}
            Saved as “{conv.contact.name}”.
          </Text>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
            <Button
              testID="link-creator"
              label="Link to agency"
              small
              variant="secondary"
              onPress={() => router.push(`/link/${conv.id}` as Href)}
            />
            <Button
              testID="create-agency"
              label="Add agency"
              small
              onPress={() =>
                router.push({
                  pathname: '/agency/new',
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
        </View>
      ) : null}

      {toolsOpen ? (
        <ScrollView
          testID="actions-row"
          horizontal
          showsHorizontalScrollIndicator={false}
          style={{ flexGrow: 0 }}
          contentContainerStyle={{ gap: 6, paddingRight: space.xl }}
        >
          {creator ? (
            <Pressable
              testID="campaign-bar"
              onPress={() =>
                router.push(
                  (campaign && collab ? `/collab/${collab.id}` : `/link/${conv.id}`) as Href,
                )
              }
              style={[s.chip, s.campaignChip, !campaign && { backgroundColor: colors.accentSoft }]}
            >
              <Ionicons
                name="link-outline"
                size={15}
                color={colors.accent}
                style={{ transform: [{ rotate: '-45deg' }] }}
              />
              <Text style={[s.chipText, { color: campaign ? colors.text : colors.accentText }]}>
                {campaign
                  ? campaign.name
                  : activeCollabs.length > 1
                    ? `Choose campaign (${activeCollabs.length})`
                    : 'Not linked to a campaign'}
              </Text>
            </Pressable>
          ) : null}
          {prActions.map((a) => (
            <Pressable
              key={a.label}
              testID={a.testID}
              onPress={a.onPress}
              accessibilityLabel={a.label}
              style={({ pressed }) => [s.chip, pressed && { backgroundColor: colors.surfaceAlt }]}
            >
              <Ionicons name={a.icon} size={15} color={colors.primary} />
              <Text style={s.chipText}>{a.label}</Text>
            </Pressable>
          ))}
        </ScrollView>
      ) : null}
    </View>
  );

  const lastIncomingId = [...conv.messages].reverse().find((m) => m.direction === 'in')?.id;

  // Studio Pro: replies that fit the latest message, shown while the composer is empty.
  const suggestions = pro && mode === 'reply' && !text.trim() ? suggestReplies(state, conv) : [];
  const showDrafted = !!drafted && mode === 'reply' && text === drafted.text;
  const composer = (
    <View>
      {showDrafted && drafted ? (
        <View style={s.drafted} testID="draft-reply">
          <Ionicons name="sparkles" size={15} color={colors.primaryText} />
          <Text style={s.draftedText} numberOfLines={2}>
            Collavue Guide drafted this reply (
            {AUTO_RULES.find((r) => r.id === drafted.rule)?.title ?? 'routine message'}) in your
            style. Check it and send.
          </Text>
          <Pressable
            testID="draft-reply-discard"
            accessibilityRole="button"
            onPress={() => {
              setText('');
              actions.clearDraftReply(conv.id);
            }}
            hitSlop={8}
          >
            <Text style={s.draftedAction}>Discard</Text>
          </Pressable>
        </View>
      ) : null}
      <TourSpot id="suggestions">
        {suggestions.length ? (
          <ScrollView
            testID="suggestions"
            horizontal
            showsHorizontalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            style={{ flexGrow: 0, marginBottom: 8 }}
            contentContainerStyle={{ gap: 6, alignItems: 'center' }}
          >
            <View style={s.suggestHead}>
              <Ionicons name="sparkles" size={14} color={colors.accent} />
              <Text style={s.suggestHeadText}>Suggested</Text>
            </View>
            {suggestions.map((sg, i) => (
              <Pressable
                key={sg.label}
                testID={`suggestion-${i}`}
                accessibilityRole="button"
                accessibilityLabel={`Use reply: ${sg.label}`}
                onPress={() => setText(sg.text)}
                style={({ pressed }) => [s.suggestion, pressed && { opacity: 0.75 }]}
              >
                <Text style={s.suggestionText} numberOfLines={1}>
                  {sg.label}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
        ) : null}
      </TourSpot>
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
        <Text style={[type.tiny, { flex: 1 }]} numberOfLines={1}>
          {mode === 'note'
            ? 'Team only'
            : `to ${isEmail ? conv.contact.email : conv.contact.phone}`}
        </Text>
      </View>
      <View style={s.composer}>
        <Pressable
          hitSlop={8}
          onPress={() =>
            showDialog({
              title: isEmail ? 'Reply' : 'Attachments',
              body: isEmail
                ? `Replies go from ${channelAccount.address} and stay in this email thread, with the same subject.`
                : 'Attachments are switched off in the demo.',
            })
          }
        >
          <Ionicons name={isEmail ? 'return-up-back' : 'attach'} size={24} color={colors.text} />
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
          {...(Platform.OS === 'web' ? { numberOfLines: 1 } : null)}
          style={[
            s.input,
            mode === 'note' && {
              backgroundColor: colors.accentSoft,
              borderColor: colors.accentSoft,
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
              backgroundColor: mode === 'note' ? colors.accent : colors.primary,
              opacity: text.trim() ? 1 : 0.5,
            },
          ]}
        >
          <Ionicons name={mode === 'note' ? 'checkmark' : 'send'} size={18} color={colors.white} />
        </Pressable>
      </View>
    </View>
  );

  return (
    <Screen tab="inbox" scroll={false} header={false} footer={composer}>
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
                  senderName={conv.contact.name}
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
            value: 'draft',
            label: 'Add to draft review',
            left: <Ionicons name="film-outline" size={20} color={colors.text} />,
          },
          {
            value: 'followup',
            label: 'Set follow-up',
            left: <Ionicons name="calendar-outline" size={20} color={colors.text} />,
          },
          {
            value: 'summary',
            label: 'Summarise conversation',
            description: pro ? undefined : 'Studio Pro',
            left: <Ionicons name="sparkles-outline" size={20} color={colors.accent} />,
          },
          ...(pro
            ? []
            : [
                {
                  value: 'suggest',
                  label: 'Suggested replies',
                  description: 'Studio Pro',
                  left: <Ionicons name="chatbubbles-outline" size={20} color={colors.accent} />,
                },
              ]),
          {
            value: 'guide',
            label: 'Ask Guide to draft a reply',
            description: 'In your team’s style, on every plan',
            left: <Ionicons name="color-wand-outline" size={20} color={colors.primary} />,
          },
          {
            value: 'auto',
            label: 'Auto-replies',
            description: autoRepliesOf(state).on ? 'On' : 'Off',
            left: <Ionicons name="flash-outline" size={20} color={colors.primary} />,
          },
          {
            value: 'unread',
            label: 'Mark as unread',
            left: <Ionicons name="mail-unread-outline" size={20} color={colors.text} />,
          },
          {
            value: 'link',
            label: agency ? 'Change agency, creator or campaign' : 'Link to agency',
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
            label: 'Open agency profile',
            left: <Ionicons name="business-outline" size={20} color={colors.text} />,
          },
        ]}
        onSelect={(v) => {
          // Let the menu close before opening the next screen or dialog.
          if (v === 'draft') setTimeout(() => addToDraftReview(), 250);
          if (v === 'followup') router.push(`/followup/${conv.id}` as Href);
          if (v === 'summary') setTimeout(showSummary, 250);
          if (v === 'suggest') setTimeout(() => askForPro('suggested replies'), 250);
          if (v === 'unread') {
            actions.setUnread(conv.id, true);
            router.back();
          }
          if (v === 'link') router.push(`/link/${conv.id}` as Href);
          if (v === 'collab' && collab) router.push(`/collab/${collab.id}` as Href);
          if (v === 'profile') openProfile();
          if (v === 'guide')
            router.push({
              pathname: '/guide',
              params: { q: `Draft a reply to ${firstName(conv.contact.name)}` },
            } as unknown as Href);
          if (v === 'auto') router.push('/auto-replies' as Href);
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

function AutoLabel() {
  return (
    <View style={s.autoLabel} testID="auto-label">
      <Ionicons name="flash" size={11} color={colors.primaryText} />
      <Text style={s.autoLabelText}>Auto-reply · Collavue Guide</Text>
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
        <Ionicons name="lock-closed" size={13} color={colors.accentText} />
        <Text style={{ fontSize: 12, fontWeight: '800', color: colors.accentText }}>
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
      return <Ionicons name="checkmark-done" size={16} color={colors.successText} />;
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
        {message.auto ? <AutoLabel /> : null}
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
  senderName,
  onRetry,
  onFollowUp,
}: {
  conv: Conversation;
  message: Message;
  senderName?: string;
  onRetry: () => void;
  onFollowUp?: () => void;
}) {
  const out = message.direction === 'out';
  const fromName = out
    ? 'June Street Café PR'
    : displayName(message.from) || senderName || conv.contact.name;
  const toLabel = out ? displayName(message.to?.[0]) || conv.contact.name : 'PR team';
  return (
    <View style={{ marginBottom: 14 }}>
      <View style={s.emailHead}>
        {out ? (
          <View style={s.brandAvatar}>
            <Text style={{ color: colors.white, fontWeight: '800' }}>JS</Text>
          </View>
        ) : (
          <Avatar name={fromName} size={52} />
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
      <View style={[s.emailBody, out && { backgroundColor: '#F4F4FF' }]}>
        {message.auto ? <AutoLabel /> : null}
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
          small
          onPress={onFollowUp}
          style={{ marginTop: 10, alignSelf: 'flex-start' }}
        />
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  headerWrap: {
    paddingHorizontal: space.lg,
    paddingTop: 6,
    paddingBottom: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.borderStrong,
    gap: 8,
  },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  topTitle: { fontSize: 17, fontWeight: '800', color: colors.text, letterSpacing: -0.2 },
  mailIcon: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: colors.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
  },
  alert: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.dangerSoft,
    borderRadius: radius.sm,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  unmatched: { backgroundColor: colors.accentSoft, borderRadius: radius.md, padding: 10 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    borderColor: colors.primary,
    borderRadius: radius.pill,
    paddingHorizontal: 11,
    height: 32,
  },
  campaignChip: { borderColor: colors.surfaceAlt, backgroundColor: colors.surfaceAlt },
  chipText: { fontSize: 13.5, fontWeight: '700', color: colors.primary },
  toggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    borderWidth: 1,
    borderColor: colors.primary,
    borderRadius: radius.pill,
    paddingHorizontal: 9,
    height: 30,
  },
  toggleOn: { backgroundColor: colors.primary },
  toggleText: { fontSize: 13, fontWeight: '700', color: colors.primary },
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
    backgroundColor: '#E9ECF6',
    borderRadius: radius.pill,
    paddingHorizontal: 12,
    paddingVertical: 5,
    marginBottom: 10,
    maxWidth: '92%',
  },
  note: {
    backgroundColor: colors.accentSoft,
    borderRadius: radius.md,
    borderLeftWidth: 4,
    borderLeftColor: colors.accent,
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
    backgroundColor: colors.primary,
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
  composer: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  input: {
    flex: 1,
    minHeight: 42,
    maxHeight: 110,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: 21,
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 9,
    fontSize: 16,
    color: colors.text,
    backgroundColor: colors.surface,
  },
  send: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
  drafted: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.primarySoft,
    borderRadius: radius.md,
    paddingHorizontal: 10,
    paddingVertical: 8,
    marginBottom: 8,
  },
  draftedText: { flex: 1, fontSize: 13, color: colors.primaryText, fontWeight: '600' },
  draftedAction: { fontSize: 13.5, fontWeight: '800', color: colors.primary },
  autoLabel: { flexDirection: 'row', alignItems: 'center', gap: 4, marginBottom: 4 },
  autoLabelText: { fontSize: 11.5, fontWeight: '800', color: colors.primaryText },
  suggestHead: { flexDirection: 'row', alignItems: 'center', gap: 4, marginRight: 2 },
  suggestHeadText: { fontSize: 12.5, fontWeight: '800', color: colors.accentText },
  suggestion: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    maxWidth: 260,
    backgroundColor: colors.accentSoft,
    borderRadius: radius.pill,
    paddingHorizontal: 12,
    height: 32,
  },
  suggestionText: { fontSize: 13.5, fontWeight: '600', color: colors.text, flexShrink: 1 },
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
