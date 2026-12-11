// Draft review: one task per draft, attached to the creator message it came from.
import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';

import { BackRow, Screen } from '../../../components/chrome';
import { showDialog } from '../../../components/dialog';
import { GuideLink } from '../../../components/guide';
import {
  Avatar,
  Button,
  Card,
  ChannelIcon,
  EmptyState,
  Field,
  KeyValueRow,
  Notice,
  Pill,
  SectionHeader,
  Title,
} from '../../../components/ui';
import {
  DAY_MS,
  domainOf,
  fmtDay,
  fmtDue,
  fmtShort,
  fmtTime,
  firstName,
  inr,
  startOfDay,
} from '../../../lib/format';
import { photos } from '../../../lib/images';
import { campaignById, conversationById, creatorById, findDraft } from '../../../store/selectors';
import { useNow, useStore } from '../../../store/store';
import { DEAL_LABEL } from '../../../store/types';
import { colors, radius, space, type } from '../../../theme';

export default function ReviewScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { state, actions, showToast } = useStore();
  const now = useNow();
  const [feedback, setFeedback] = useState('');
  const found = findDraft(state, id);

  if (!found) {
    return (
      <Screen tab="campaigns">
        <BackRow />
        <EmptyState icon="film-outline" title="Draft not found" />
      </Screen>
    );
  }

  const { collab, draft } = found;
  const creator = creatorById(state, collab.creatorId);
  const campaign = campaignById(state, collab.campaignId);
  const conv = conversationById(state, draft.conversationId);
  const source = conv?.messages.find((m) => m.id === draft.messageId);
  const daysLeft = Math.round((startOfDay(collab.deadline) - startOfDay(now)) / DAY_MS);
  const first = creator ? firstName(creator.name) : 'the creator';
  // Replies go to the agency manager in the thread, about their creator.
  const to = conv ? firstName(conv.contact.name) : first;
  const whose = conv && creator && conv.contact.name !== creator.name ? `${first}’s` : 'the';

  function replyWith(text: string) {
    if (!conv) return;
    router.dismissTo({ pathname: '/conversation/[id]', params: { id: conv.id, prefill: text } });
  }

  function approve() {
    actions.reviewDraft(draft.id, 'approved');
    showToast({
      icon: 'check',
      title: `${draft.title} approved`,
      body: 'Reply to the agency, then add the live link once posted.',
    });
  }

  function requestChanges() {
    if (!feedback.trim()) {
      showDialog({
        title: 'Add your feedback',
        body: 'Tell the agency what to change before asking for a revision.',
      });
      return;
    }
    actions.reviewDraft(draft.id, 'changes_requested', feedback.trim());
    showToast({
      icon: 'check',
      title: 'Revision requested',
      body: 'Send the feedback to the agency from here.',
    });
  }

  const approvedReply = `Hi ${to}, ${whose} ${collab.deliverable.replace(/^1 /, '')} looks great. Approved! Please post it by ${fmtShort(
    collab.deadline,
  )} and share the live link here.`;
  const changesReply = `Hi ${to}, thanks for ${whose === 'the' ? 'the' : whose} draft! A few changes before it goes live: ${draft.feedback ?? feedback}`;

  return (
    <Screen tab="campaigns">
      <BackRow
        label="Draft review"
        icon={<Ionicons name="film-outline" size={18} color={colors.text} />}
      />
      <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: space.sm }}>
        {creator ? <Avatar name={creator.name} avatar={creator.avatar} size={56} /> : null}
        <View style={{ marginLeft: 12, flex: 1 }}>
          <Title style={{ marginTop: 0, marginBottom: 0, fontSize: 26 }}>{draft.title}</Title>
          <Text style={type.small}>
            {creator?.name} · {campaign?.name}
          </Text>
        </View>
      </View>

      <Pressable
        testID="draft-preview"
        style={{ marginTop: space.lg }}
        onPress={() =>
          showDialog({
            title: draft.title,
            body: `${draft.url}\n\nIn production this opens the creator’s draft. Demo links are fictional.`,
          })
        }
      >
        <Image source={photos[draft.thumb ?? 'glass']} style={s.preview} resizeMode="cover" />
        <View style={s.play}>
          <Ionicons name="play" size={30} color={colors.white} style={{ marginLeft: 4 }} />
        </View>
        <View style={s.previewBar}>
          <Ionicons name="open-outline" size={16} color={colors.white} />
          <Text style={{ color: colors.white, fontWeight: '600' }}>{domainOf(draft.url)}</Text>
        </View>
      </Pressable>

      <View style={{ marginTop: space.md }}>
        <KeyValueRow icon="videocam-outline" label="Deliverable" value={collab.deliverable} />
        <KeyValueRow
          icon="cash-outline"
          label="Agreed fee"
          value={
            collab.dealType === 'barter'
              ? 'Barter'
              : `${inr(collab.fee)} · ${DEAL_LABEL[collab.dealType]}`
          }
        />
        <KeyValueRow
          icon="calendar-outline"
          label="Go-live by"
          value={`${fmtDay(collab.deadline)}${daysLeft >= 0 ? ` · ${daysLeft === 0 ? 'today' : `${daysLeft} days left`}` : ' · overdue'}`}
        />
      </View>

      {source && conv ? (
        <>
          <SectionHeader title="Source message" />
          <Card
            testID="source-message"
            onPress={() => router.push(`/conversation/${conv.id}` as Href)}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 }}>
              <ChannelIcon channel={conv.channel} />
              <Text style={type.small}>
                {conv.channel === 'email' ? 'Email' : 'WhatsApp'} · {fmtDue(source.at, now)}
              </Text>
              <Text
                style={[
                  type.small,
                  { marginLeft: 'auto', color: colors.primary, fontWeight: '700' },
                ]}
              >
                Open
              </Text>
            </View>
            <Text style={[type.body, { fontStyle: 'italic' }]} numberOfLines={3}>
              “{source.body}”
            </Text>
          </Card>
        </>
      ) : null}

      <SectionHeader title="Decision" />
      {draft.status === 'pending' ? (
        <>
          <GuideLink testID="guide-link-draft" question="What should I check in a draft?" />
          <Field
            testID="feedback"
            label="Feedback for a revision"
            placeholder="e.g. Show the Winter Spice latte in the first three seconds"
            value={feedback}
            onChangeText={setFeedback}
            multiline
          />
          <View style={{ gap: 10 }}>
            <Button
              testID="approve"
              label="Approve draft"
              icon="checkmark-circle-outline"
              onPress={approve}
            />
            <Button
              testID="request-changes"
              label="Request changes"
              icon="create-outline"
              variant="secondary"
              onPress={requestChanges}
            />
          </View>
        </>
      ) : (
        <>
          <Notice
            tone={draft.status === 'approved' ? 'green' : 'red'}
            icon={draft.status === 'approved' ? 'checkmark-circle' : 'create-outline'}
            title={draft.status === 'approved' ? 'Approved' : 'Changes requested'}
            body={`${draft.reviewedAt ? `${fmtDay(draft.reviewedAt)}, ${fmtTime(draft.reviewedAt)}` : ''}${draft.feedback ? ` · “${draft.feedback}”` : ''}`}
          />
          <View style={{ gap: 10 }}>
            {conv ? (
              <Button
                testID="reply-creator"
                label={`Reply to ${to} ${conv.channel === 'email' ? 'by email' : 'on WhatsApp'}`}
                icon={conv.channel === 'email' ? 'mail-outline' : 'logo-whatsapp'}
                onPress={() =>
                  replyWith(draft.status === 'approved' ? approvedReply : changesReply)
                }
              />
            ) : null}
            {draft.status === 'approved' ? (
              <Button
                testID="go-publish"
                label={collab.publishedUrl ? 'View published post' : 'Add published link'}
                icon="link-outline"
                variant="secondary"
                onPress={() => router.push(`/collab/${collab.id}` as Href)}
              />
            ) : null}
          </View>
        </>
      )}
      <View style={{ marginTop: space.lg }}>
        <Pill
          label={`Version ${draft.version} · received ${fmtDay(draft.receivedAt)}`}
          tone="beige"
          icon="time-outline"
        />
      </View>
    </Screen>
  );
}

const s = StyleSheet.create({
  preview: {
    width: '100%',
    height: 200,
    borderRadius: radius.lg,
    backgroundColor: colors.surfaceAlt,
  },
  play: {
    position: 'absolute',
    top: 70,
    left: '50%',
    marginLeft: -30,
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewBar: {
    position: 'absolute',
    left: 12,
    bottom: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(0,0,0,0.5)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.pill,
  },
});
