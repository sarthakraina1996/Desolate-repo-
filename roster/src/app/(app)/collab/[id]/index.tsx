// One creator booked through an agency for one campaign: agreement, workflow, drafts, published
// post and conversations.
import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { BackRow, Screen } from '../../../../components/chrome';
import { showDialog } from '../../../../components/dialog';
import { askForPro, ProRow, useIsPro } from '../../../../components/pro';
import { TourSpot } from '../../../../components/tour';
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
  ToggleRow,
  TruckIcon,
} from '../../../../components/ui';
import {
  compactIndian,
  DAY_MS,
  firstName,
  fmtDay,
  fmtListTime,
  fmtShort,
  fmtTime,
  groupIndian,
  inr,
  parseAmount,
} from '../../../../lib/format';
import {
  agencyOf,
  campaignById,
  codeStats,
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
  const pro = useIsPro();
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
  const agency = agencyOf(state, creator);
  const campaign = campaignById(state, collab.campaignId);
  const convs = conversationsForCollab(state, collab);
  const pendingDraft = [...collab.drafts].reverse().find((d) => d.status === 'pending');
  const codeVisits = codeStats(state, collab.id);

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
      body: 'Paste the draft link the agency sent. It becomes one review task in Today.',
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

  function editCode() {
    showDialog({
      title: 'Creator code',
      body: 'Customers mention this code at the counter. Staff enter it when they record the bill, and the visit counts for this creator.',
      input: { initial: collab!.code ?? '', placeholder: 'AANYA10' },
      actions: [
        { label: 'Cancel', style: 'cancel' },
        {
          label: 'Save',
          style: 'primary',
          onPress: (v) => {
            const r = actions.setCode(collab!.id, v);
            if (!r.ok) showDialog({ title: 'Code not saved', body: r.error });
          },
        },
      ],
    });
  }

  function fetchResults() {
    const r = actions.fetchInstagramResults(collab!.id);
    if (!r) return;
    setReach(`${r.reach}`);
    setEng(`${r.engagements}`);
    showToast({
      icon: 'check',
      title: 'Results fetched from Instagram',
      body: `${compactIndian(r.reach)} reach · ${compactIndian(r.engagements)} engagements`,
    });
  }

  function askToConnect() {
    const name = creator?.name ?? 'The creator';
    showDialog({
      title: `Ask ${firstName(name)} to connect Instagram`,
      body: `Collavue sends ${agency ? `${agency.contact.name} at ${agency.name}` : name} a secure link to pass on. Once ${firstName(name)} connects their Instagram creator account, results for this post can be fetched. Simulated in the demo.`,
      actions: [
        { label: 'Cancel', style: 'cancel' },
        {
          label: 'Send link',
          style: 'primary',
          onPress: () => {
            if (!creator) return;
            actions.connectInstagram(creator.id);
            showToast({
              icon: 'check',
              title: `${firstName(name)} connected Instagram`,
              body: 'Simulated. You can now fetch results for this post.',
            });
          },
        },
      ],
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
              ? 'Waiting for the draft from the agency. When it arrives on WhatsApp or email, use “Add to draft review” in the conversation.'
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
                style={[type.body, { color: colors.primary, fontWeight: '700', marginTop: 4 }]}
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
            {collab.metricsSource === 'instagram' ? (
              <Pill label="From Instagram" tone="green" icon="logo-instagram" />
            ) : (
              <Pill label="Entered manually" tone="accent" icon="create-outline" />
            )}
          </View>
          <TourSpot id="instagram">
            {pro ? (
              creator?.instagramConnected ? (
                <Button
                  testID="fetch-instagram"
                  label="Fetch from Instagram"
                  icon="logo-instagram"
                  variant="secondary"
                  small
                  style={{ alignSelf: 'flex-start', marginBottom: space.md }}
                  onPress={fetchResults}
                />
              ) : (
                <Button
                  testID="connect-instagram"
                  label={`Ask ${firstName(creator?.name ?? 'creator')} to connect Instagram`}
                  icon="logo-instagram"
                  variant="secondary"
                  small
                  style={{ alignSelf: 'flex-start', marginBottom: space.md }}
                  onPress={askToConnect}
                />
              )
            ) : (
              <ProRow
                testID="locked-instagram"
                icon="logo-instagram"
                label="Fetch results from Instagram"
                description="Instead of typing reach and engagements"
                feature="Instagram results"
              />
            )}
          </TourSpot>
          {collab.metricsSource === 'instagram' && collab.metricsFetchedAt ? (
            <Text style={[type.tiny, { marginTop: -6, marginBottom: 8 }]}>
              Fetched {fmtDay(collab.metricsFetchedAt)}, {fmtTime(collab.metricsFetchedAt)}. Edit
              below to override.
            </Text>
          ) : null}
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

      {agency ? (
        <KeyValueRow
          icon="business-outline"
          label="Booked through"
          value={`${agency.name} · ${agency.contact.name}`}
          onPress={() => router.push(`/agency/${agency.id}` as Href)}
        />
      ) : null}
      <KeyValueRow
        icon="megaphone-outline"
        label="Campaign"
        value={campaign?.name ?? ''}
        onPress={() => campaign && router.push(`/campaign/${campaign.id}` as Href)}
      />
      <KeyValueRow icon="play-circle-outline" label="Deliverable" value={collab.deliverable} />
      <KeyValueRow
        icon="cash-outline"
        label={agency ? 'Agency quote' : 'Agreed fee'}
        value={
          collab.dealType === 'barter'
            ? 'Barter · no fee'
            : `${inr(collab.fee)}${agency ? ` incl. ${agency.feePercent}% fee` : ''}`
        }
      />
      <KeyValueRow icon="pricetag-outline" label="Deal type" value={DEAL_LABEL[collab.dealType]} />
      <KeyValueRow icon="calendar-outline" label="Deadline" value={fmtDay(collab.deadline)} />
      {pro ? (
        <KeyValueRow
          icon="ticket-outline"
          label="Creator code"
          value={
            collab.code
              ? `${collab.code} · ${codeVisits.visits} ${codeVisits.visits === 1 ? 'visit' : 'visits'}${codeVisits.sales ? ` · ₹${groupIndian(codeVisits.sales)}` : ''}`
              : 'Add code'
          }
          onPress={editCode}
        />
      ) : (
        <KeyValueRow
          customIcon={<Ionicons name="lock-closed-outline" size={20} color={colors.accentText} />}
          label="Creator code"
          value="Studio Pro"
          onPress={() => askForPro('creator codes')}
        />
      )}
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
      {collab.stage !== 'published' ? (
        <TourSpot id="reminders">
          <View style={{ marginTop: space.md }}>
            {pro ? (
              <ToggleRow
                testID="reminders"
                icon="alarm-outline"
                label="Deadline reminders on WhatsApp"
                description={`${fmtDay(collab.deadline - 2 * DAY_MS)} and ${fmtDay(collab.deadline)}, 10:00 am`}
                value={!!collab.reminders}
                onChange={(v) => {
                  actions.setReminders(collab.id, v);
                  if (v)
                    showToast({
                      icon: 'check',
                      title: 'Deadline reminders on',
                      body: `${agency ? `${agency.contact.name} at ${agency.name}` : firstName(creator?.name ?? 'The creator')} gets a WhatsApp reminder about ${firstName(creator?.name ?? 'the creator')}’s post before ${fmtShort(collab.deadline)}.`,
                    });
                }}
              />
            ) : (
              <ProRow
                testID="locked-reminders"
                icon="alarm-outline"
                label="Deadline reminders on WhatsApp"
                description="Two days before, and on the morning it is due"
                feature="deadline reminders"
              />
            )}
          </View>
        </TourSpot>
      ) : null}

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
                    d.status === 'pending' ? 'accent' : d.status === 'approved' ? 'green' : 'red'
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
          <TruckIcon size={18} color={colors.accentText} />
          <Text style={type.small}>Kit in transit since {fmtShort(collab.gift.dispatchedAt)}</Text>
        </View>
      ) : null}
    </Screen>
  );
}
