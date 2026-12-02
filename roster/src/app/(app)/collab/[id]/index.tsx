// One creator inside one campaign: agreement, workflow, drafts, published post and conversations.
import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { BackRow, Screen } from '../../../../components/chrome';
import { showDialog } from '../../../../components/dialog';
import {
  Avatar,
  Button,
  Card,
  ChannelIcon,
  EmptyState,
  Field,
  KeyValueRow,
  Pill,
  SectionHeader,
  StagePill,
  Timeline,
  TruckIcon,
} from '../../../../components/ui';
import { fmtDay, fmtListTime, fmtShort, inr, parseAmount } from '../../../../lib/format';
import {
  campaignById,
  conversationsForCollab,
  creatorById,
  stageAtLeast,
} from '../../../../store/selectors';
import { useNow, useStore } from '../../../../store/store';
import { DEAL_LABEL, STAGE_LABEL, type Stage } from '../../../../store/types';
import { colors, space, type } from '../../../../theme';

const FLOW: Stage[] = [
  'shortlisted',
  'contacted',
  'confirmed',
  'draft_received',
  'approved',
  'published',
];

export default function CollabScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { state, actions, showToast } = useStore();
  const now = useNow();
  const collab = state.collabs.find((c) => c.id === id);
  const [url, setUrl] = useState('');
  const [reach, setReach] = useState(collab?.reach != null ? `${collab.reach}` : '');
  const [eng, setEng] = useState(collab?.engagements != null ? `${collab.engagements}` : '');

  if (!collab) {
    return (
      <Screen tab="campaigns">
        <BackRow />
        <EmptyState icon="megaphone-outline" title="Not found" />
      </Screen>
    );
  }

  const creator = creatorById(state, collab.creatorId);
  const campaign = campaignById(state, collab.campaignId);
  const convs = conversationsForCollab(state, collab);
  const pendingDraft = [...collab.drafts].reverse().find((d) => d.status === 'pending');

  const flowItems = FLOW.map((st) => {
    const label =
      st === 'approved' && collab.stage === 'changes_requested'
        ? STAGE_LABEL.changes_requested
        : STAGE_LABEL[st];
    const done =
      st === 'approved'
        ? collab.stage === 'approved' || collab.stage === 'published'
        : st === 'draft_received'
          ? stageAtLeast(collab.stage, 'draft_received')
          : stageAtLeast(collab.stage, st);
    return { label, done };
  });

  function addDraftLink() {
    showDialog({
      title: 'Add draft link',
      body: 'Paste the creator’s draft link. It becomes one review task in Today.',
      input: { placeholder: 'https://' },
      actions: [
        { label: 'Cancel', style: 'cancel' },
        {
          label: 'Add to review',
          style: 'primary',
          onPress: (v) => {
            if (!/^https?:\/\/\S+\.\S+/i.test(v.trim())) {
              showDialog({
                title: 'That is not a link',
                body: 'Paste a full link starting with https://',
              });
              return;
            }
            const draftId = actions.addDraftLink(collab!.id, v.trim());
            if (draftId) router.push(`/review/${draftId}` as Href);
          },
        },
      ],
    });
  }

  function savePublished() {
    const u = url.trim();
    if (!/^https?:\/\/\S+\.\S+/i.test(u)) {
      showDialog({
        title: 'Add the full post link',
        body: 'For example https://www.instagram.com/reel/…',
      });
      return;
    }
    actions.publish(collab!.id, u);
    setUrl('');
    showToast({
      icon: 'check',
      title: 'Marked as published',
      body: 'The campaign report now includes this post.',
    });
  }

  function saveMetrics() {
    actions.setMetrics(
      collab!.id,
      reach ? parseAmount(reach) : undefined,
      eng ? parseAmount(eng) : undefined,
    );
    showToast({
      icon: 'check',
      title: 'Results saved',
      body: 'Shown as entered manually in the report.',
    });
  }

  let nextStep: React.ReactNode = null;
  switch (collab.stage) {
    case 'shortlisted':
      nextStep = (
        <Button
          testID="mark-contacted"
          label="Mark as contacted"
          onPress={() => actions.setStage(collab.id, 'contacted')}
        />
      );
      break;
    case 'contacted':
      nextStep = (
        <Button
          testID="mark-confirmed"
          label="Mark as confirmed"
          onPress={() => {
            if (collab.dealType !== 'barter' && !collab.fee) {
              showDialog({
                title: 'Save the agreement first',
                body: 'Record the fee, deliverable and deadline before confirming.',
                actions: [
                  { label: 'Not now', style: 'cancel' },
                  {
                    label: 'Edit agreement',
                    style: 'primary',
                    onPress: () => router.push(`/collab/${collab.id}/agreement` as Href),
                  },
                ],
              });
              return;
            }
            actions.setStage(collab.id, 'confirmed');
          }}
        />
      );
      break;
    case 'confirmed':
    case 'changes_requested':
      nextStep = (
        <>
          <Text style={[type.small, { marginBottom: 8 }]}>
            {collab.stage === 'confirmed'
              ? 'Waiting for the creator’s draft. When it arrives on WhatsApp or email, use “Add to draft review” in the conversation.'
              : 'Waiting for the revised draft.'}
          </Text>
          <Button
            label={collab.stage === 'confirmed' ? 'Add draft link' : 'Add revised draft link'}
            variant="secondary"
            icon="link-outline"
            onPress={addDraftLink}
          />
        </>
      );
      break;
    case 'draft_received':
      nextStep = pendingDraft ? (
        <Button
          testID="review-draft"
          label="Review draft"
          icon="film-outline"
          onPress={() => router.push(`/review/${pendingDraft.id}` as Href)}
        />
      ) : null;
      break;
    case 'approved':
      nextStep = (
        <>
          <Field
            testID="published-url"
            label="Published post URL"
            placeholder="https://www.instagram.com/reel/…"
            value={url}
            onChangeText={setUrl}
            autoCapitalize="none"
            keyboardType="url"
          />
          <Button
            testID="save-published"
            label="Save published link"
            icon="checkmark-circle-outline"
            onPress={savePublished}
          />
        </>
      );
      break;
    case 'published':
      nextStep = (
        <>
          <Card style={{ marginBottom: space.md }}>
            <Text style={type.small}>
              Published {collab.publishedAt ? fmtDay(collab.publishedAt) : ''}
            </Text>
            <Pressable
              onPress={() => showDialog({ title: 'Published post', body: collab.publishedUrl })}
            >
              <Text
                style={[type.body, { color: colors.green, fontWeight: '700', marginTop: 4 }]}
                numberOfLines={1}
              >
                {collab.publishedUrl}
              </Text>
            </Pressable>
          </Card>
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: 6,
            }}
          >
            <Text style={type.label}>Results</Text>
            <Pill label="Entered manually" tone="saffron" icon="create-outline" />
          </View>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <View style={{ flex: 1 }}>
              <Field
                testID="reach"
                label="Reach"
                value={reach}
                onChangeText={setReach}
                keyboardType="number-pad"
                placeholder="0"
              />
            </View>
            <View style={{ flex: 1 }}>
              <Field
                testID="engagements"
                label="Engagements"
                value={eng}
                onChangeText={setEng}
                keyboardType="number-pad"
                placeholder="0"
              />
            </View>
          </View>
          <Button
            testID="save-metrics"
            label="Save results"
            variant="secondary"
            onPress={saveMetrics}
          />
        </>
      );
      break;
  }

  return (
    <Screen tab="campaigns">
      <BackRow
        label={campaign?.name ?? 'Campaign'}
        icon={<Ionicons name="megaphone-outline" size={18} color={colors.text} />}
      />
      <View style={{ flexDirection: 'row', alignItems: 'center', marginVertical: space.md }}>
        {creator ? <Avatar name={creator.name} avatar={creator.avatar} size={96} /> : null}
        <View style={{ marginLeft: space.lg, flex: 1 }}>
          <Pressable onPress={() => creator && router.push(`/creator/${creator.id}` as Href)}>
            <Text style={[type.title, { fontSize: 28, marginBottom: 2 }]}>{creator?.name}</Text>
          </Pressable>
          <Text style={[type.body, { color: colors.textMuted }]}>{creator?.handle}</Text>
          <View style={{ marginTop: 6 }}>
            <StagePill stage={collab.stage} />
          </View>
        </View>
      </View>

      <KeyValueRow
        icon="megaphone-outline"
        label="Campaign"
        value={campaign?.name ?? ''}
        onPress={() => campaign && router.push(`/campaign/${campaign.id}` as Href)}
      />
      <KeyValueRow icon="play-circle-outline" label="Deliverable" value={collab.deliverable} />
      <KeyValueRow
        icon="cash-outline"
        label="Agreed fee"
        value={collab.dealType === 'barter' ? 'Barter · no fee' : inr(collab.fee)}
      />
      <KeyValueRow icon="pricetag-outline" label="Deal type" value={DEAL_LABEL[collab.dealType]} />
      <KeyValueRow icon="calendar-outline" label="Deadline" value={fmtDay(collab.deadline)} />
      {collab.gift ? (
        <KeyValueRow
          customIcon={<Ionicons name="gift-outline" size={20} color={colors.text} />}
          label="Gift"
          value={`${collab.gift.item} · ${collab.gift.deliveredAt ? 'Delivered' : collab.gift.dispatchedAt ? 'In transit' : 'Not dispatched'}`}
          onPress={() => router.push(`/collab/${collab.id}/kit` as Href)}
        />
      ) : null}
      <Button
        testID="edit-agreement"
        label="Edit agreement"
        small
        variant="secondary"
        icon="create-outline"
        style={{ alignSelf: 'flex-start', marginTop: space.md }}
        onPress={() => router.push(`/collab/${collab.id}/agreement` as Href)}
      />

      <SectionHeader title="Workflow" />
      <Timeline items={flowItems} />
      <View style={{ marginTop: space.sm }}>{nextStep}</View>

      {collab.drafts.length ? (
        <>
          <SectionHeader title="Drafts" />
          {[...collab.drafts].reverse().map((d) => (
            <Card
              key={d.id}
              onPress={() => router.push(`/review/${d.id}` as Href)}
              style={{ marginBottom: 10 }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <Ionicons name="film-outline" size={22} color={colors.text} />
                <View style={{ flex: 1, marginLeft: 10 }}>
                  <Text style={type.h3}>{d.title}</Text>
                  <Text style={type.small}>
                    Received {fmtShort(d.receivedAt)}
                    {d.feedback ? ` · “${d.feedback}”` : ''}
                  </Text>
                </View>
                <Pill
                  label={
                    d.status === 'pending'
                      ? 'To review'
                      : d.status === 'approved'
                        ? 'Approved'
                        : 'Changes requested'
                  }
                  tone={
                    d.status === 'pending' ? 'saffron' : d.status === 'approved' ? 'green' : 'red'
                  }
                />
              </View>
            </Card>
          ))}
        </>
      ) : null}

      <SectionHeader title="Conversations" />
      {convs.length === 0 ? (
        <Text style={type.small}>
          No conversation linked to this campaign yet. Link one from Inbox.
        </Text>
      ) : (
        convs.map((c) => {
          const last = [...c.messages]
            .reverse()
            .find((m) => m.direction === 'in' || m.direction === 'out');
          return (
            <Card
              key={c.id}
              testID={`collab-conv-${c.channel}`}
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
              </View>
            </Card>
          );
        })
      )}

      <SectionHeader title="Activity" />
      <Timeline
        items={[...collab.history]
          .reverse()
          .map((h) => ({ label: h.text, meta: fmtShort(h.at), done: true }))}
      />
      {collab.gift?.dispatchedAt && !collab.gift.deliveredAt ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <TruckIcon size={18} color={colors.saffronText} />
          <Text style={type.small}>Kit in transit since {fmtShort(collab.gift.dispatchedAt)}</Text>
        </View>
      ) : null}
    </Screen>
  );
}
