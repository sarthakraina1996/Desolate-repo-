// Link conversation: the agency it is with, the creator on their roster it is about, and the
// campaign booking it belongs to.
import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Image, Text, View } from 'react-native';

import { AgencyMark } from '../../../components/agency';
import { BackRow, Screen } from '../../../components/chrome';
import {
  Avatar,
  Button,
  Card,
  ChannelIcon,
  EmptyState,
  SelectField,
  Title,
  type Option,
} from '../../../components/ui';
import { fmtDue, inr } from '../../../lib/format';
import { photos } from '../../../lib/images';
import {
  activeCollabsForCreator,
  agenciesOf,
  agencyForConversation,
  campaignById,
  collabsForCreator,
  conversationById,
  isCampaignActive,
  rosterOf,
} from '../../../store/selectors';
import { useNow, useStore } from '../../../store/store';
import { colors, radius, space, type } from '../../../theme';

const NEW = '__new';
const NONE = '__none';

export default function LinkScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { state, actions, showToast } = useStore();
  const now = useNow();
  const conv = conversationById(state, id);
  const [agencyId, setAgencyId] = useState<string | undefined>(
    () => agencyForConversation(state, conv)?.id,
  );
  const [creatorId, setCreatorId] = useState<string | undefined>(conv?.creatorId);
  const [target, setTarget] = useState<string | undefined>(() => {
    if (conv?.collabId) return conv.collabId;
    if (conv?.creatorId) {
      const active = activeCollabsForCreator(state, conv.creatorId, now);
      if (active.length === 1) return active[0].id;
    }
    return undefined;
  });

  if (!conv) {
    return (
      <Screen tab="inbox">
        <BackRow />
        <EmptyState icon="link-outline" title="Conversation not found" />
      </Screen>
    );
  }

  const last =
    [...conv.messages].reverse().find((m) => m.direction === 'in') ??
    conv.messages[conv.messages.length - 1];

  const agencyOptions: Option[] = [
    ...agenciesOf(state).map((a) => ({
      value: a.id,
      label: a.name,
      description: `${a.contact.name} · ${a.city}`,
      left: <AgencyMark agency={a} size={32} />,
    })),
    {
      value: NEW,
      label: 'Add a new agency',
      description: `From ${conv.contact.phone ?? conv.contact.email}`,
      left: <Ionicons name="add-circle-outline" size={24} color={colors.primary} />,
    },
  ];

  const creatorOptions: Option[] = [
    ...(agencyId ? rosterOf(state, agencyId) : []).map((c) => ({
      value: c.id,
      label: c.name,
      description: `${c.handle} · ${c.city}`,
      left: <Avatar name={c.name} avatar={c.avatar} size={32} />,
    })),
    {
      value: NONE,
      label: 'Not about one creator',
      left: <Ionicons name="people-outline" size={22} color={colors.textMuted} />,
    },
  ];

  const collabs = creatorId ? collabsForCreator(state, creatorId) : [];
  const campaignOptions: Option[] = [
    ...collabs.map((col) => {
      const camp = campaignById(state, col.campaignId);
      return {
        value: col.id,
        label: camp?.name ?? 'Campaign',
        description: `${col.deliverable} · ${col.dealType === 'barter' ? 'Barter' : inr(col.fee)}${camp && !isCampaignActive(camp, now) ? ' · ended' : ''}`,
        left: <Ionicons name="link-outline" size={22} color={colors.accent} />,
      };
    }),
    ...state.campaigns
      .filter(
        (camp) => isCampaignActive(camp, now) && !collabs.some((c) => c.campaignId === camp.id),
      )
      .map((camp) => ({
        value: `add:${camp.id}`,
        label: `Add to ${camp.name}`,
        description: 'Shortlists the creator for this campaign',
        left: <Ionicons name="add-circle-outline" size={22} color={colors.primary} />,
      })),
    {
      value: NONE,
      label: 'No campaign yet',
      left: <Ionicons name="remove-circle-outline" size={22} color={colors.textMuted} />,
    },
  ];

  function chooseAgency(v: string) {
    if (!conv) return;
    if (v === NEW) {
      router.push({
        pathname: '/agency/new',
        params: {
          fromConversation: conv.id,
          name: conv.contact.name,
          phone: conv.contact.phone ?? '',
          email: conv.contact.email ?? '',
        },
      });
      return;
    }
    setAgencyId(v);
    setCreatorId(undefined);
    setTarget(undefined);
  }

  function chooseCreator(v: string) {
    if (v === NONE) {
      setCreatorId(undefined);
      setTarget(undefined);
      return;
    }
    setCreatorId(v);
    const active = activeCollabsForCreator(state, v, now);
    setTarget(active.length === 1 ? active[0].id : undefined);
  }

  function save() {
    if (!conv || !agencyId) return;
    let collabId: string | undefined;
    if (creatorId && target?.startsWith('add:')) {
      collabId = actions.addCreatorsToCampaign(target.slice(4), [creatorId])[0];
    } else if (creatorId && target && target !== NONE) {
      collabId = target;
    }
    actions.linkConversation(conv.id, { agencyId, creatorId, collabId });
    showToast({ icon: 'check', title: 'Conversation linked' });
    router.back();
  }

  return (
    <Screen
      tab="inbox"
      footer={<Button testID="save-link" label="Save link" onPress={save} disabled={!agencyId} />}
    >
      <BackRow
        label="Inbox"
        icon={<Ionicons name="mail-outline" size={18} color={colors.text} />}
      />
      <Title>Link conversation</Title>
      <Card style={{ marginBottom: space.lg }}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Avatar
            name={conv.contact.name}
            avatar={state.creators.find((c) => c.id === creatorId)?.avatar}
            size={52}
          />
          <View style={{ flex: 1, marginLeft: 12 }}>
            <Text style={type.h3}>{conv.contact.name}</Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <ChannelIcon channel={conv.channel} size={16} />
              <Text style={type.small} numberOfLines={1}>
                {conv.channel === 'email' ? conv.subject : conv.contact.phone}
              </Text>
            </View>
          </View>
          <Text style={type.tiny}>{last ? fmtDue(last.at, now) : ''}</Text>
        </View>
        {last?.link?.thumb ? (
          <Image
            source={photos[last.link.thumb]}
            style={{ width: '100%', height: 120, borderRadius: radius.md, marginTop: 12 }}
          />
        ) : null}
        {last ? (
          <Text style={[type.body, { marginTop: 10 }]} numberOfLines={3}>
            {last.body}
          </Text>
        ) : null}
      </Card>
      <SelectField
        testID="link-agency-select"
        label="Agency"
        value={agencyId}
        options={agencyOptions}
        onChange={chooseAgency}
        placeholder="Choose the agency"
      />
      <SelectField
        testID="link-creator-select"
        label="About which creator"
        value={creatorId ?? (agencyId ? NONE : undefined)}
        options={creatorOptions}
        onChange={chooseCreator}
        placeholder={agencyId ? 'Choose a creator on their roster' : 'Choose the agency first'}
      />
      <SelectField
        testID="link-campaign-select"
        label="Campaign"
        value={target}
        options={campaignOptions}
        onChange={setTarget}
        placeholder={creatorId ? 'Choose a campaign' : 'Choose a creator first'}
        icon={<Ionicons name="link-outline" size={20} color={colors.accent} />}
      />
    </Screen>
  );
}
